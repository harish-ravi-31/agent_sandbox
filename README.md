# agent_sandbox

> A local permission sandbox for AI coding agents. Today it wraps Claude Code; the architecture generalises to any agent that exposes pre-tool-use hooks.

**Stop worrying about what your overnight agent is doing.** This is a small desktop tool that puts a firewall between Claude Code and your machine. You pick folders, commands, and network destinations in a simple web UI, and every tool call the agent makes gets checked against your rules before it runs.

## Why this exists

Claude Code can edit files, run shell commands, and hit the network. That is powerful — and risky if you are sleeping while it works. The two existing options are both bad:

- `--dangerously-skip-permissions` — lets the agent do anything, no brakes.
- The default per-call prompts — exhausting, breaks flow, impossible to leave running unattended.

`claude-sandbox` is the middle ground: click once in a UI to set the rules, and every session from then on obeys them silently.

## What it looks like

A single web page at `http://localhost:9876`:

```
┌─────────────────────────────────────────────────────────────┐
│ Claude Sandbox     ● 2 sessions   [Autonomous|Interactive] │
├─────────────────────────────────────────────────────────────┤
│ Folders Claude can touch                                    │
│   ✓ ~/dev_projects/my-app       [read+write ▾]  remove      │
│   ✓ ~/dev_projects/notes        [read only  ▾]  remove      │
│                                                             │
│ Command clusters                                            │
│   Research (read-only)          ☑ allow all                 │
│     ls — list files in a directory                          │
│     cat / head / tail — read a file's contents              │
│     grep — search text inside files                         │
│     ...                                                     │
│   Dev tools (build & test)      ☑ allow all                 │
│     npm / pnpm / yarn — JavaScript package managers         │
│     pytest / jest — run tests                               │
│   Write ops (modifies your repo) ☐ allow all                │
│                                                             │
│ Always blocked (deny-list wins over any allow)              │
│   sudo · ssh · scp · az · kubectl · curl | sh               │
│                                                             │
│ Network   ● allow-list   ○ any   ○ none                     │
│   github.com · npmjs.com · pypi.org · anthropic.com         │
│                                                             │
│ Audit log                                                   │
│   [10:41:02] s-abc · Bash     · allow · cluster/research    │
│   [10:41:07] s-abc · Bash     · deny  · always blocked: az  │
│   [10:41:12] s-abc · Write    · deny  · outside allowed     │
└─────────────────────────────────────────────────────────────┘
```

## How it works

Three pieces:

1. **A local server** at `localhost:9876` that owns your rules (`~/.claude-sandbox/config.json`).
2. **Shell hooks** that Claude Code runs on session start, session end, and before every tool call. They `curl` the server: *"Claude wants to do X — is that OK?"*
3. **A managed block in `~/.claude/settings.json`** as a safety net. Even if the server is down, the always-blocked list still applies.

One configuration. Every future Claude session obeys it. No per-session setup.

## Two modes

- **Autonomous** (default) — unknown things get denied silently. Designed for overnight use.
- **Interactive** — unknown things pop up a modal in the UI: *"Claude wants to run `curl https://example.com`. Allow once / Deny"*. Designed for pair-coding.

The always-blocked list is hard-deny regardless of mode.

## Install

```bash
git clone https://github.com/harish-ravi-31/agent_sandbox.git claude-sandbox
cd claude-sandbox
npm install
npm link                    # makes `claude-sandbox` available on PATH
claude-sandbox install      # writes hooks, installs launchd agent (macOS)
claude-sandbox              # opens the UI in your browser
```

## Configure before you start a Claude session

A fresh install has an empty folder list, which means Claude will be denied from reading or writing *anything* until you configure. Before starting a new Claude Code session:

1. Open the UI: `claude-sandbox`
2. Add at least one folder you want Claude to work in
3. Enable the command clusters you need (Research and Dev are on by default; Write is off)
4. Click **Save**
5. Start a new `claude` session (existing sessions don't pick up the new config)

Check the statusline — it should show `● sandbox · autonomous · N sessions`.

## Uninstall

```bash
claude-sandbox uninstall        # removes hooks, launchd agent, managed keys in settings.json
rm -rf ~/.claude-sandbox        # optional: also remove config + audit log
```

Your other Claude Code settings (theme, model, custom permissions, etc.) are preserved.

## Known limitations

Honest list — read before committing to using this:

- **macOS only** for auto-start on login. Linux/Windows would need systemd / Task Scheduler equivalents, not done yet.
- **Unknown agent tools are denied.** Claude Code has many internal tools beyond the big ones (Agent, TodoWrite, Skill, etc.). The rules engine today only classifies Bash, Read/Edit/Write, WebFetch/WebSearch, and Grep/Glob — everything else falls through to deny. That locks Claude out of planning and task-tracking features. Fix is drafted in `CLAUDE.md`.
- **Compound command bypass.** `npm run build && sudo x` currently matches `npm` as the leading prefix and allows the whole chain. Needs a proper token scanner.
- **Network domains UI is read-only.** You can't add or remove domains from the browser yet — edit `~/.claude-sandbox/config.json` directly.
- **No "Allow always".** Interactive mode has Allow-once and Deny only; your decision doesn't persist to config.
- **Single profile.** No one-click switching between e.g. "overnight-strict" and "daytime-dev".

## Testing

```bash
npm test                 # 38 unit + integration tests (Node built-in test runner)
./test/hooks.test.sh     # shell hook integration
```

## Project layout

- `bin/claude-sandbox.js` — CLI entry
- `src/` — server, rules engine, config, install logic
- `hooks/` — the four shell scripts Claude Code runs
- `public/` — single-page web UI (vanilla JS, no build step)
- `daemon/` — macOS launchd template
- `test/` — tests
- `docs/superpowers/` — design spec and implementation plan that built this

See `CLAUDE.md` for architecture notes and follow-up work.

## License

MIT.
