# claude-sandbox

A local web UI + Express server that sandboxes every Claude Code session on your machine. Point-and-click folder and command allow-lists, live audit log, Interactive/Autonomous mode toggle.

## Install

```bash
npx claude-sandbox install   # copies hooks into ~/.claude-sandbox/hooks, writes ~/.claude/settings.json managed block, installs launchd agent (macOS)
npx claude-sandbox           # opens http://127.0.0.1:9876 in your browser
```

## Uninstall

```bash
npx claude-sandbox uninstall
```

## How it works

- Single source of truth: `~/.claude-sandbox/config.json`.
- `~/.claude/settings.json` gets a managed block (hooks, permissions, statusLine) that mirrors your config. Your other settings are preserved.
- The hooks call `http://127.0.0.1:9876/check` for each tool call. If the server is down, the hook fail-safe denies.
- Audit log: `~/.claude-sandbox/audit.log`.

See `docs/superpowers/specs/2026-04-16-claude-sandbox-design.md` for full architecture.
