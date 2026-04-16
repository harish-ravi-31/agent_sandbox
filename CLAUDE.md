# CLAUDE.md

Guidance for Claude Code (and humans) working on this repo.

## One-paragraph summary

`claude-sandbox` puts a permission firewall in front of every Claude Code session on the user's machine. It is a local Express server + static web UI + shell hooks installed into `~/.claude/settings.json`. Hooks POST every tool call to the server; the server evaluates against the user's config and returns `allow` / `deny` / `ask`. `settings.json` also gets a managed deny-list as a second layer that still applies when the server is down.

## Architecture map

Top-down reading order:

- `bin/claude-sandbox.js` — CLI entry, forwards to `src/cli.js`
- `src/cli.js` — subcommand dispatch: `install`, `uninstall`, `serve`, `start-if-needed`, `version`, default (opens UI)
- `src/server.js` — Express app with all endpoints
- `src/defaults.js` — shipped cluster definitions and default config
- `src/lib/config.js` — load / save / validate `~/.claude-sandbox/config.json`
- `src/lib/rules.js` — **the decision engine.** `evaluate(config, tool, input) → {decision, reason}`
- `src/lib/sessions.js` — in-memory session registry
- `src/lib/audit.js` — append-only JSONL log at `~/.claude-sandbox/audit.log`
- `src/lib/settings-block.js` — managed block writer for `~/.claude/settings.json`
- `src/lib/install.js` — copies hooks to `~/.claude-sandbox/hooks/`, writes the settings block, optionally installs the launchd agent
- `src/lib/launchd.js` — macOS LaunchAgent plist generation + load / unload
- `hooks/*.sh` — the four shell scripts Claude Code actually executes per session
- `public/` — the single-page web UI (vanilla JS, no build step)
- `daemon/com.claude-sandbox.plist.tmpl` — launchd template
- `test/` — unit + integration tests (Node built-in test runner)

## Design decisions worth knowing

- **Fixed port 9876.** Hooks hardcode this. Do not randomize it. Override via `CLAUDE_SANDBOX_PORT` env var for tests.
- **Single source of truth.** The UI only edits `~/.claude-sandbox/config.json`. The server derives the managed block in `~/.claude/settings.json` from config on every save. Never edit `settings.json` directly from the UI.
- **Fail-safe deny.** If the server is unreachable mid-session, the hook exits 2 ("block"). Better to interrupt Claude than let an unchecked command through.
- **Snake_case field names in HTTP.** Real Claude Code hooks send `tool_name` / `tool_input` / `session_id`, not camelCase. Server normalises both shapes so the same endpoint serves real hooks and programmatic tests.
- **No TypeScript, no build step, no bundler.** Node 20+'s built-in test runner, vanilla JS, express. Minimum surface area.
- **Autonomous is the default mode.** Interactive is opt-in. Overnight unattended use is the primary target.

## Known issues and follow-ups

Ranked by importance. These were identified during the build-and-test cycle that produced the current commit and are NOT yet fixed.

### 1. Unknown tools default to deny — USER-HOSTILE BUG

`src/lib/rules.js` ends with `return { decision: 'deny', reason: 'unknown tool: X' }`. Claude Code has many internal tools beyond the big five — `Agent`, `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList`, `Skill`, `ToolSearch`, `ScheduleWakeup`, `EnterPlanMode` and so on. Most are harmless internal orchestration. Default-denying them means a fresh install with default config locks Claude out of planning and task-tracking features entirely.

**Fix:** change the fallback to `allow` and add an `unknownToolPolicy` config key (`'allow' | 'deny' | 'ask'`, default `'allow'`). Update `test/rules.test.js` accordingly. The strictly-enforced tools stay enforced; only the internal orchestration tools flip to default-allow.

### 2. Compound command bypass

`rules.js:matchesAlwaysBlocked` matches as a leading prefix only. `npm run build && sudo rm -rf x` matches `npm` (allowed by the Dev cluster) and the `sudo` half is never checked. Any `&&`, `;`, `||`, backticks, `$(...)` can chain into a blocked command.

**Fix:** scan the full command string for every always-blocked token regardless of position. Split on shell separators before cluster-prefix matching. Add tests.

### 3. Audit log rendering stays stuck on "loading…"

`public/app.js` leaves the default `loading…` text until `refreshAudit()` runs. If the `loadConfig().then(loadClusters).then(refresh)` chain breaks earlier (e.g. running an old server that lacks the `/clusters` endpoint), the UI stays stuck on loading forever with no error visible.

**Fix:** run `refreshSessions()` and `refreshAudit()` unconditionally from their own entry points, not gated on the cluster-load success.

### 4. Network domains UI is read-only

Users can only edit `allowedDomains` / `blockedDomains` by hand-editing `config.json`. Add add/remove controls in `public/app.js`.

### 5. "Allow always" button missing from interactive modal

Spec called for Allow-once / Allow-always / Deny. Implementation has Allow-once / Deny only. "Allow always" needs an endpoint that writes the decision back to config (which list to update depends on tool type).

### 6. launchd binary path uses `process.argv[1]`

Works when `npm link` is used from the cloned repo, but a real `npm install -g` would put the script at a different path. Fix: resolve the install path via `require.resolve` or copy the script into `~/.claude-sandbox/app/` as the original design called for.

### 7. Hook execution via `curl`

Every tool call spawns a new `curl` process. Dependency-free (important for an install flow that doesn't require any runtime on the user's machine), but adds ~20ms per call. At typical usage this is invisible. At high rates, consider a node-based hook.

### 8. No kill-switch

Spec mentioned a big red "abort all sessions" button. Not implemented. Would need sessions to hold an open channel (SSE stream) so the server can push a kill event.

### 9. macOS only

Linux user systemd services and Windows services are feasible but untested. The rest of the codebase (server, hooks using POSIX bash) should port fine to Linux. Windows would need PowerShell hook variants.

### 10. Compound hook composition

If the user has other tools that install PreToolUse / SessionStart hooks (e.g. other plugins), we overwrite the entire `hooks` key in settings.json. Should merge instead — preserve other tools' hooks. Also sensitive: those other hooks run *before* or *after* ours, and the first non-zero exit code wins.

## How the sandbox self-deploys on macOS

1. `claude-sandbox install`
2. `installHooks()` copies `hooks/*.sh` → `~/.claude-sandbox/hooks/` with mode 0o755
3. `writeManagedBlock()` updates `~/.claude/settings.json` with:
   - `hooks.{SessionStart, SessionEnd, PreToolUse}` → hook script paths
   - `permissions.{allow, deny}` mirroring config rules
   - `statusLine` → `statusline.sh`
   - `_claudeSandboxManaged` sentinel with timestamp
4. `installLaunchd()` writes `~/Library/LaunchAgents/com.claude-sandbox.plist` and `launchctl load`s it
5. The server starts. Every subsequent `claude` invocation runs inside the sandbox.

`uninstall` reverses all four steps. Other `settings.json` keys (theme, model, non-managed permissions) are preserved by the sentinel-guarded merge.

## Development

```bash
npm install
npm test                                        # 38 tests
./test/hooks.test.sh                            # shell hook integration

# Run the server with an isolated home (safe — won't touch your real config):
CLAUDE_SANDBOX_HOME=/tmp/sandbox-dev \
CLAUDE_SANDBOX_TEST_MODE=1 \
node bin/claude-sandbox.js serve
```

**Do NOT run `claude-sandbox install` during development** unless you are ready to have the sandbox intercept your own working Claude Code session. To exercise the install path safely, use an isolated home:

```bash
CLAUDE_SANDBOX_HOME=/tmp/sandbox-dev claude-sandbox install
```

## How this repo was built

See `docs/superpowers/specs/2026-04-16-claude-sandbox-design.md` for the full design spec and `docs/superpowers/plans/2026-04-16-claude-sandbox.md` for the 13-task implementation plan that produced the current commit. Both were written before the first line of implementation code.
