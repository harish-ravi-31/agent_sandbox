# Claude Sandbox — Design Spec

**Date:** 2026-04-16
**Status:** design approved, awaiting implementation plan

## Goal

A standalone desktop tool that makes Claude Code's permissions model legible and safe for humans. The user opens a local web UI, clicks folders and command clusters to allow, and every new Claude Code session on the machine runs inside that sandbox. Designed specifically for overnight/unattended runs where silent, reliable enforcement matters more than fancy features.

## Non-goals

- No multi-machine sync. Local-only.
- No authentication or multi-user support — single-user desktop tool.
- No OS-level sandbox (no `sandbox-exec`, no Docker). Enforcement is through Claude Code's own hook + permissions layer; we are NOT trying to contain a compromised Claude process.
- No MCP server management in MVP (deferred — the common block-list cases are CLI commands).
- No named-profile switching in MVP. One config, one mode toggle.

## Architecture

Four components, all local:

```
 ┌─────────────────────────────────┐
 │  Web UI (browser, localhost)    │
 │  - Folders, clusters, audit log │
 └───────────────▲─────────────────┘
                 │ HTTP
 ┌───────────────┴─────────────────┐
 │  Control server (Node)          │◄── reads/writes ~/.claude-sandbox/config.json
 │  - /check (hook queries)        │◄── reads/writes ~/.claude/settings.json
 │  - /sessions (register/deregister)
 │  - /audit (log stream)          │
 └───────────▲─────────▲───────────┘
             │         │ HTTP
 ┌───────────┴──┐   ┌──┴──────────────────┐
 │ SessionStart │   │ PreToolUse hook     │
 │ SessionEnd   │   │ (every tool call)   │
 │ hooks        │   │                     │
 └──────────────┘   └─────────────────────┘
    (installed into ~/.claude/settings.json, fire in every Claude session)
```

**Control server** is the single source of truth. Hooks are thin HTTP clients. The UI edits rules through the server; saving writes both the server's own config and `~/.claude/settings.json` (defense-in-depth so basic deny rules still apply if the server is down).

## Components

### CLI: `npx claude-sandbox`

Entry point. Three subcommands:

- `npx claude-sandbox` (no args) — start the server if not running, open the UI in the default browser.
- `npx claude-sandbox install` — one-time setup. Writes the SessionStart/SessionEnd/PreToolUse hooks into `~/.claude/settings.json`. Installs a launchd agent (macOS) so the server auto-starts on login.
- `npx claude-sandbox start-if-needed` — lightweight command used by hooks; starts the server if not running, exits immediately if it is. Returns in <200 ms on the hot path.
- `npx claude-sandbox uninstall` — remove hooks, remove launchd agent, leave config file in place.

### Control server (Node, Express)

Fixed port `9876` (override via `CLAUDE_SANDBOX_PORT` env var, but the default must be stable so hooks always find the server). If the port is busy at startup, the CLI fails loudly — never wander to a random port, that breaks hooks silently.

Endpoints:

- `POST /sessions/register` — body `{sessionId, cwd, pid, startedAt}`. Server stores in memory.
- `POST /sessions/deregister` — body `{sessionId}`. Removes from memory.
- `GET  /sessions` — list of connected sessions (for UI).
- `POST /check` — body `{sessionId, tool, input}`. Returns `{decision: "allow" | "deny" | "ask", reason}`. In Interactive mode an `ask` pushes an event to the UI and blocks until the user clicks; in Autonomous mode `ask` becomes `deny`.
- `GET  /audit` — recent audit log entries (UI polls or uses SSE).
- `GET /config` / `POST /config` — read/write the rules.

### Config file: `~/.claude-sandbox/config.json`

Single source of truth for the UI and server. Shape:

```json
{
  "mode": "autonomous",
  "folders": [
    { "path": "/Users/home/dev_projects/shooting_game", "write": true },
    { "path": "/Users/home/dev_projects/notes",          "write": false }
  ],
  "clusters": {
    "research": { "enabled": true },
    "dev":      { "enabled": true },
    "write":    { "enabled": false }
  },
  "extraAllowCommands": ["make build", "pytest"],
  "alwaysBlockCommands": ["az", "kubectl", "sudo", "ssh", "scp", "rm -rf /"],
  "network": {
    "policy": "allowlist",
    "allowedDomains": ["github.com", "npmjs.com", "pypi.org", "anthropic.com"],
    "blockedDomains": ["*.azure.com", "*.k8s.io"]
  }
}
```

Clusters are defined in server code (not config), so defaults update when the tool updates. Users toggle clusters on/off and add their own extras.

### Hooks (installed into `~/.claude/settings.json`)

Each hook is a tiny shell script that shells out to `curl` (to avoid bundling a JS runtime into the hook path):

- **SessionStart** — `curl -s -X POST localhost:9876/sessions/register -d @<hook input>`. Also prints a banner to stderr that Claude Code surfaces in the session ("connected to sandbox · session abc123 · mode autonomous"). If the curl fails (server down), prints "⚠ sandbox server unreachable — falling back to settings.json only" and exits 0 (non-blocking).
- **PreToolUse** — `curl -s -X POST localhost:9876/check -d @<hook input>`. Reads the JSON response; exits 2 with stderr message if `decision=deny`; blocks on the response if `decision=ask` (server holds the HTTP connection open until user clicks in UI). If curl fails (server down): **fail-safe deny** for anything not already allowed by settings.json. Never fall through silently.
- **SessionEnd** — `curl -s -X POST localhost:9876/sessions/deregister -d @<hook input>`. Fire-and-forget.

### Statusline addition

Claude Code's `statusLine` command is set by `install` to a small script that calls `GET /sessions/<my sessionId>/status` and prints:

```
● sandbox · autonomous · 2 sessions
```

Green dot if server reachable, red if not. This gives the user an at-a-glance "am I actually covered?" check inside every Claude session.

### Settings.json integration (defense-in-depth)

On every config save, the server also rewrites `~/.claude/settings.json`'s `permissions.allow` / `permissions.deny` to mirror the current rules. So even if the control server is killed, basic hardcoded denies (az, kubectl, sudo, etc.) still block. The hook adds the richer layer on top (URL allow-list, folder bounds, ask-mode).

We write a managed block delimited by sentinel comments so manual edits to other settings.json keys are preserved.

## UI

### Layout

Single-page, top-to-bottom:

1. **Header** — Mode toggle (Interactive / Autonomous), session count ("2 connected"), big save button. Header is sticky.
2. **Folders** — smart-suggestion list (current cwd of any connected session, recent cwds, warning on ~/.claude). Each entry has read-only / read+write dropdown. Manual add.
3. **Command clusters** — three green/amber boxes (Research, Dev, Write) with per-cluster "Allow all" and a list of commands-with-descriptions. User can individually toggle commands inside a cluster.
4. **Always blocked** — red box. Pre-populated with az, kubectl, sudo, ssh, scp, `curl | sh`, `rm -rf /`. User can add more.
5. **Network** — allow-list mode radio + domain lists.
6. **Audit log** — bottom panel. Live-streams the last 100 entries: `[timestamp] session-abc · tool · command · decision · rule`. Clicking an entry marked "denied" offers "allow this pattern" which opens an edit row.
7. **Interactive-mode prompt overlay** — when Interactive mode is on and a session hits an `ask`, a modal appears: "session-abc wants to run `curl github.com` — Allow once / Allow always / Deny".

### Default clusters (shipped, not in config file)

- **Research** (read-only): `ls`, `cat`, `head`, `tail`, `grep`, `find`, `git log`, `git status`, `git diff`, `file`, `which`.
- **Dev**: `npm`, `pnpm`, `yarn`, `pytest`, `jest`, `node`, `python`, `ruby`, `go test`.
- **Write**: `git add`, `git commit`, `git checkout`, `git switch`, `git branch`, `mkdir`, `mv`, `cp`, `touch`, `ln`.

Each command has a plain-English description the UI displays alongside it.

### Smart folder suggestions

When opening the UI, the server gathers:

- `cwd` of every currently-connected session.
- Recent cwds from the last 30 days of audit log.
- Git repo roots under `~/dev_projects/` (configurable detector path).

Suggestions are ranked: currently-active sessions first, then recent, then detected-but-untouched. The `~/.claude` directory is always suggested with a **red warning** ("contains credentials — blocking by default").

### Audit log

Single JSONL file at `~/.claude-sandbox/audit.log`, rotated at 10 MB. Every `/check` result written as one line. UI tails the file.

## Data flow

**Saving rules:**
UI → `POST /config` → server writes `~/.claude-sandbox/config.json` → server rewrites managed block in `~/.claude/settings.json` → returns OK to UI.

**Session lifecycle:**
`claude` launches → SessionStart hook fires → `POST /sessions/register` → server broadcasts to UI (SSE) → UI shows new session. Session exits → SessionEnd → deregister.

**Tool-call check (Autonomous mode):**
Claude proposes tool call → PreToolUse hook fires → `POST /check` → server evaluates: is tool call against folders, cluster state, always-blocked, network rules → returns `allow` or `deny` with reason. If `deny`, hook exits 2 with reason — Claude sees the reason and moves on.

**Tool-call check (Interactive mode):**
Same, but for novel tool calls not covered by allow/deny, server returns `ask`. UI shows the prompt modal. User clicks Allow-once / Allow-always / Deny. Server resolves the held HTTP response → hook proceeds accordingly. If "Allow always," config is updated in place.

## Reliability and fail-safe

The whole point is overnight reliability, so this is not an afterthought.

**Server not running when SessionStart fires:** hook prints a visible warning to the session, and the SessionStart hook itself attempts `npx claude-sandbox start-if-needed` (a lightweight start command that returns quickly if already running). If that fails too, session continues but with settings.json-only enforcement (which still blocks the hard-deny list).

**Server crashes mid-session:** the PreToolUse hook detects connection refused → fails closed (exit 2, "sandbox unreachable — denying as a precaution"). Better to block a real command than let an attacker-in-a-bad-branch slip by.

**Hook script itself errors (e.g. malformed JSON):** Claude Code treats non-zero exit as block. We rely on this.

**launchd agent keeps server alive:** installed by `claude-sandbox install`. KeepAlive=true. Restart on crash.

**Config corruption:** server validates `config.json` on load. If invalid: refuse to start, log loudly, keep hooks in fail-closed mode.

## Testing strategy

- **Unit**: server endpoints (node test runner). Hook shell scripts tested with fixture inputs via a shim that intercepts curl.
- **Integration**: spin up the server, fake a Claude session (send register → check → deregister), verify decisions match expected.
- **Soak test**: start server, start 2-3 Claude sessions, leave running for 2 hours, verify memory doesn't grow and all checks stay <50 ms.
- **Manual**: install, run one overnight job, review audit log next morning.

## MVP scope (v0.1)

- `claude-sandbox`, `install`, `uninstall` commands.
- Server with the endpoints above.
- All three hooks.
- The UI with every section described, but single-profile only.
- Statusline script.
- launchd agent on macOS.

## Deferred (v0.2+)

- Named profiles with one-click switch ("dev", "overnight-batch", "research-only").
- Linux systemd agent (MVP is macOS-only).
- MCP server allow/deny.
- Kill-switch big red button ("abort all connected sessions").
- Audit log search and filter UI.
- Plain-English explanations of denied calls written automatically into CLAUDE.md per project.

## Open questions

None blocking. Marking complete.
