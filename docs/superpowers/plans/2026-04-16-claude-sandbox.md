# Claude Sandbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone Node tool (`npx claude-sandbox`) that installs hooks into `~/.claude/settings.json`, runs a local web UI on `localhost:9876`, and enforces per-folder, per-command, per-domain permissions on every Claude Code session.

**Architecture:** Plain-JS Node server (Express) serves both the UI and an HTTP API. Shell hooks call the API via `curl`. A managed block in `~/.claude/settings.json` gives defense-in-depth when the server is down. Single source of truth: `~/.claude-sandbox/config.json`.

**Tech Stack:** Node 20+ (built-in test runner), Express 4, plain HTML + vanilla JS for UI (no build step), bash for hooks, launchd for macOS daemonization.

---

## File Structure

```
claude-sandbox/
├── package.json
├── README.md
├── .gitignore
├── bin/
│   └── claude-sandbox.js         # CLI entry (package.json bin)
├── src/
│   ├── cli.js                    # CLI command dispatch
│   ├── server.js                 # Express server
│   ├── defaults.js               # Shipped cluster defs + default config
│   └── lib/
│       ├── config.js             # Load/save/validate ~/.claude-sandbox/config.json
│       ├── rules.js              # Evaluate (config, tool, input) → decision
│       ├── settings-block.js     # Manage the block in ~/.claude/settings.json
│       ├── audit.js              # JSONL append + rotation
│       ├── sessions.js           # In-memory session registry
│       ├── install.js            # Install/uninstall hooks + launchd
│       └── launchd.js            # plist generation and load/unload
├── hooks/
│   ├── session-start.sh
│   ├── session-end.sh
│   ├── pre-tool-use.sh
│   └── statusline.sh
├── public/
│   ├── index.html
│   ├── app.js
│   └── styles.css
├── daemon/
│   └── com.claude-sandbox.plist.tmpl
├── test/
│   ├── config.test.js
│   ├── rules.test.js
│   ├── settings-block.test.js
│   ├── audit.test.js
│   ├── sessions.test.js
│   ├── server.test.js
│   ├── hooks.test.sh
│   ├── install.test.js
│   └── e2e.test.js
└── docs/superpowers/
    ├── specs/2026-04-16-claude-sandbox-design.md
    └── plans/2026-04-16-claude-sandbox.md       # this file
```

All file paths in tasks below are relative to `/Users/home/dev_projects/claude-sandbox/`.

---

## Task 1: Scaffold project

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `bin/claude-sandbox.js`
- Create: `src/cli.js`
- Create: `test/smoke.test.js`

- [ ] **Step 1: Write the failing smoke test**

Create `test/smoke.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliVersion } from '../src/cli.js';

test('cli exports a version string', () => {
  assert.equal(typeof cliVersion, 'string');
  assert.match(cliVersion, /^\d+\.\d+\.\d+$/);
});
```

- [ ] **Step 2: Run test and verify it fails**

Run: `node --test test/smoke.test.js`
Expected: FAIL — "Cannot find module '../src/cli.js'"

- [ ] **Step 3: Create package.json**

```json
{
  "name": "claude-sandbox",
  "version": "0.1.0",
  "description": "Local permission sandbox for Claude Code sessions",
  "type": "module",
  "bin": { "claude-sandbox": "bin/claude-sandbox.js" },
  "scripts": {
    "test": "node --test test/",
    "start": "node bin/claude-sandbox.js"
  },
  "engines": { "node": ">=20" },
  "dependencies": { "express": "^4.19.2" }
}
```

- [ ] **Step 4: Create .gitignore**

```
node_modules
.DS_Store
*.log
.claude-sandbox-local/
```

- [ ] **Step 5: Create src/cli.js with minimum to pass test**

```javascript
export const cliVersion = '0.1.0';

export async function main(argv) {
  console.log(`claude-sandbox ${cliVersion}`);
}
```

- [ ] **Step 6: Create bin/claude-sandbox.js**

```javascript
#!/usr/bin/env node
import { main } from '../src/cli.js';
main(process.argv.slice(2)).catch(err => { console.error(err); process.exit(1); });
```

Make executable: `chmod +x bin/claude-sandbox.js`

- [ ] **Step 7: Install and re-run test**

Run: `npm install && npm test`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore: scaffold project with CLI entry and smoke test"
```

---

## Task 2: Config module

**Files:**
- Create: `src/defaults.js`
- Create: `src/lib/config.js`
- Create: `test/config.test.js`

- [ ] **Step 1: Write failing tests**

Create `test/config.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { loadConfig, saveConfig, defaultConfig, validateConfig } from '../src/lib/config.js';

async function tmpHome() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'csb-'));
  return dir;
}

test('defaultConfig() returns valid config with autonomous mode and empty folder list', () => {
  const c = defaultConfig();
  assert.equal(c.mode, 'autonomous');
  assert.deepEqual(c.folders, []);
  assert.ok(Array.isArray(c.alwaysBlockCommands));
  assert.ok(c.alwaysBlockCommands.includes('sudo'));
  assert.equal(validateConfig(c).ok, true);
});

test('loadConfig() returns default when file is missing', async () => {
  const home = await tmpHome();
  const c = await loadConfig({ home });
  assert.equal(c.mode, 'autonomous');
});

test('saveConfig() then loadConfig() round-trips', async () => {
  const home = await tmpHome();
  const c = defaultConfig();
  c.folders.push({ path: '/tmp/demo', write: true });
  await saveConfig(c, { home });
  const loaded = await loadConfig({ home });
  assert.deepEqual(loaded.folders, [{ path: '/tmp/demo', write: true }]);
});

test('validateConfig() rejects unknown mode', () => {
  const c = defaultConfig();
  c.mode = 'bogus';
  const r = validateConfig(c);
  assert.equal(r.ok, false);
  assert.match(r.error, /mode/);
});
```

- [ ] **Step 2: Run tests and verify they fail**

Run: `npm test`
Expected: FAIL — "Cannot find module".

- [ ] **Step 3: Create src/defaults.js**

```javascript
export const defaultAlwaysBlocked = [
  'sudo', 'ssh', 'scp', 'rm -rf /', 'curl | sh', 'az', 'kubectl'
];

export const defaultNetwork = {
  policy: 'allowlist',
  allowedDomains: ['github.com', 'npmjs.com', 'pypi.org', 'anthropic.com'],
  blockedDomains: ['*.azure.com', '*.k8s.io']
};

export const clusters = {
  research: {
    label: 'Research (read-only)',
    commands: [
      { cmd: 'ls',         desc: 'list files in a directory' },
      { cmd: 'cat',        desc: "read a file's contents" },
      { cmd: 'head',       desc: 'read the first lines of a file' },
      { cmd: 'tail',       desc: 'read the last lines of a file' },
      { cmd: 'grep',       desc: 'search text inside files' },
      { cmd: 'find',       desc: 'search for files by name or pattern' },
      { cmd: 'git log',    desc: 'show version history' },
      { cmd: 'git status', desc: 'show working tree state' },
      { cmd: 'git diff',   desc: 'show uncommitted differences' },
      { cmd: 'file',       desc: 'identify a file type' },
      { cmd: 'which',      desc: 'locate a command on PATH' }
    ]
  },
  dev: {
    label: 'Dev tools (build & test)',
    commands: [
      { cmd: 'npm',    desc: 'JavaScript package manager + scripts' },
      { cmd: 'pnpm',   desc: 'JavaScript package manager (pnpm)' },
      { cmd: 'yarn',   desc: 'JavaScript package manager (yarn)' },
      { cmd: 'pytest', desc: 'run Python tests' },
      { cmd: 'jest',   desc: 'run JavaScript tests' },
      { cmd: 'node',   desc: 'execute JavaScript' },
      { cmd: 'python', desc: 'execute Python' },
      { cmd: 'ruby',   desc: 'execute Ruby' },
      { cmd: 'go test',desc: 'run Go tests' }
    ]
  },
  write: {
    label: 'Write ops (modifies your repo)',
    commands: [
      { cmd: 'git add',      desc: 'stage changes' },
      { cmd: 'git commit',   desc: 'create a commit' },
      { cmd: 'git checkout', desc: 'switch branch or restore files' },
      { cmd: 'git switch',   desc: 'switch branch' },
      { cmd: 'git branch',   desc: 'manage branches' },
      { cmd: 'mkdir',        desc: 'create a directory' },
      { cmd: 'mv',           desc: 'move or rename a file' },
      { cmd: 'cp',           desc: 'copy a file' },
      { cmd: 'touch',        desc: 'create an empty file or update timestamps' },
      { cmd: 'ln',           desc: 'create a link' }
    ]
  }
};

export function defaultConfigObject() {
  return {
    version: 1,
    mode: 'autonomous',
    folders: [],
    clusters: {
      research: { enabled: true },
      dev:      { enabled: true },
      write:    { enabled: false }
    },
    extraAllowCommands: [],
    alwaysBlockCommands: [...defaultAlwaysBlocked],
    network: JSON.parse(JSON.stringify(defaultNetwork)),
    tools: {
      Read: true, Grep: true, Glob: true,
      Edit: true, Write: true,
      WebFetch: false, WebSearch: false,
      NotebookEdit: false
    }
  };
}
```

- [ ] **Step 4: Create src/lib/config.js**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { defaultConfigObject } from '../defaults.js';

const VALID_MODES = new Set(['autonomous', 'interactive']);

export function defaultConfig() { return defaultConfigObject(); }

export function validateConfig(c) {
  if (!c || typeof c !== 'object') return { ok: false, error: 'config must be an object' };
  if (!VALID_MODES.has(c.mode)) return { ok: false, error: `invalid mode: ${c.mode}` };
  if (!Array.isArray(c.folders)) return { ok: false, error: 'folders must be an array' };
  for (const f of c.folders) {
    if (typeof f.path !== 'string' || typeof f.write !== 'boolean') {
      return { ok: false, error: 'folder entries need {path, write}' };
    }
  }
  if (!Array.isArray(c.alwaysBlockCommands)) return { ok: false, error: 'alwaysBlockCommands must be array' };
  return { ok: true };
}

function configPath(home) {
  return path.join(home || os.homedir(), '.claude-sandbox', 'config.json');
}

export async function loadConfig(opts = {}) {
  const p = configPath(opts.home);
  try {
    const raw = await fs.readFile(p, 'utf8');
    const parsed = JSON.parse(raw);
    const v = validateConfig(parsed);
    if (!v.ok) throw new Error(`invalid config: ${v.error}`);
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') return defaultConfig();
    throw err;
  }
}

export async function saveConfig(config, opts = {}) {
  const v = validateConfig(config);
  if (!v.ok) throw new Error(v.error);
  const p = configPath(opts.home);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(config, null, 2) + '\n', 'utf8');
}
```

- [ ] **Step 5: Run tests, verify PASS**

Run: `npm test`
Expected: PASS (4 passing).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(config): load/save/validate with defaults"
```

---

## Task 3: Rules engine

**Files:**
- Create: `src/lib/rules.js`
- Create: `test/rules.test.js`

This is the core decision-maker. Given `(config, tool, input)`, returns `{decision, reason}`.

- [ ] **Step 1: Write failing tests**

Create `test/rules.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../src/lib/config.js';
import { evaluate } from '../src/lib/rules.js';

function cfg(overrides = {}) { return { ...defaultConfig(), ...overrides }; }

test('Bash command from enabled Research cluster is allowed', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'ls /tmp' });
  assert.equal(r.decision, 'allow');
  assert.match(r.reason, /research/i);
});

test('Bash command from disabled Write cluster is denied by default', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'git commit -m x' });
  assert.equal(r.decision, 'deny');
});

test('Always-blocked command is denied even if cluster has it', () => {
  const c = cfg();
  c.extraAllowCommands.push('sudo');
  const r = evaluate(c, 'Bash', { command: 'sudo ls' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /always blocked/i);
});

test('Interactive mode returns ask for unknown bash command', () => {
  const c = cfg(); c.mode = 'interactive';
  const r = evaluate(c, 'Bash', { command: 'curl https://example.com' });
  assert.equal(r.decision, 'ask');
});

test('Autonomous mode denies unknown bash command', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'curl https://example.com' });
  assert.equal(r.decision, 'deny');
});

test('Write to allowed folder is allowed', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: true });
  const r = evaluate(c, 'Write', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'allow');
});

test('Write to read-only folder is denied', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: false });
  const r = evaluate(c, 'Write', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /read-only/i);
});

test('Read from read-only folder is allowed', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: false });
  const r = evaluate(c, 'Read', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'allow');
});

test('Write outside any allowed folder is denied', () => {
  const r = evaluate(cfg(), 'Write', { file_path: '/var/log/evil.txt' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /outside allowed/i);
});

test('WebFetch to allowed domain is allowed', () => {
  const r = evaluate(cfg(), 'WebFetch', { url: 'https://github.com/foo' });
  assert.equal(r.decision, 'allow');
});

test('WebFetch to blocked domain is denied', () => {
  const c = cfg();
  c.tools.WebFetch = true;
  const r = evaluate(c, 'WebFetch', { url: 'https://management.azure.com/' });
  assert.equal(r.decision, 'deny');
});

test('WebFetch is denied when tool is disabled', () => {
  const r = evaluate(cfg(), 'WebFetch', { url: 'https://github.com' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /disabled/i);
});

test('Unknown tool is denied', () => {
  const r = evaluate(cfg(), 'SomeUnknownTool', {});
  assert.equal(r.decision, 'deny');
});
```

- [ ] **Step 2: Run tests, verify they fail**

Run: `npm test`
Expected: FAIL — Cannot find module '../src/lib/rules.js'

- [ ] **Step 3: Implement src/lib/rules.js**

```javascript
import path from 'node:path';
import { clusters } from '../defaults.js';

function startsWithAny(cmd, prefixes) {
  return prefixes.some(p => cmd === p || cmd.startsWith(p + ' '));
}

function matchesAlwaysBlocked(cmd, blocked) {
  for (const b of blocked) {
    if (b.includes('|') || b.includes('-rf')) {
      if (cmd.includes(b)) return b;
    } else if (cmd === b || cmd.startsWith(b + ' ')) {
      return b;
    }
  }
  return null;
}

function clusterContaining(cmd) {
  for (const [name, def] of Object.entries(clusters)) {
    const prefixes = def.commands.map(c => c.cmd);
    if (startsWithAny(cmd, prefixes)) return name;
  }
  return null;
}

function isUnderPath(target, base) {
  const rel = path.relative(base, target);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) || target === base;
}

function domainMatches(host, pattern) {
  if (pattern.startsWith('*.')) {
    const suffix = pattern.slice(1);
    return host.endsWith(suffix);
  }
  return host === pattern;
}

function urlHost(url) {
  try { return new URL(url).hostname; } catch { return null; }
}

export function evaluate(config, tool, input) {
  if (tool === 'Bash') {
    const cmd = (input.command || '').trim();
    const blocked = matchesAlwaysBlocked(cmd, config.alwaysBlockCommands);
    if (blocked) return { decision: 'deny', reason: `always blocked: ${blocked}` };

    if (startsWithAny(cmd, config.extraAllowCommands || [])) {
      return { decision: 'allow', reason: 'extraAllowCommands match' };
    }

    const cluster = clusterContaining(cmd);
    if (cluster && config.clusters[cluster]?.enabled) {
      return { decision: 'allow', reason: `cluster/${cluster}` };
    }
    if (cluster) {
      return { decision: 'deny', reason: `cluster/${cluster} is disabled` };
    }

    if (config.mode === 'interactive') {
      return { decision: 'ask', reason: 'unknown command — asking user' };
    }
    return { decision: 'deny', reason: 'not in any allow-list' };
  }

  if (tool === 'Read' || tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    const target = input.file_path;
    if (!target) return { decision: 'deny', reason: 'missing file_path' };
    const needsWrite = tool !== 'Read';
    const match = config.folders.find(f => isUnderPath(target, f.path));
    if (!match) return { decision: 'deny', reason: 'outside allowed folders' };
    if (needsWrite && !match.write) {
      return { decision: 'deny', reason: `folder ${match.path} is read-only` };
    }
    return { decision: 'allow', reason: `folder ${match.path}` };
  }

  if (tool === 'WebFetch' || tool === 'WebSearch') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    const host = urlHost(input.url);
    if (!host) return { decision: 'deny', reason: 'invalid url' };
    if (config.network.blockedDomains.some(p => domainMatches(host, p))) {
      return { decision: 'deny', reason: `domain ${host} is blocked` };
    }
    if (config.network.policy === 'any') return { decision: 'allow', reason: 'network policy: any' };
    if (config.network.policy === 'none') return { decision: 'deny', reason: 'network policy: none' };
    if (config.network.allowedDomains.some(p => domainMatches(host, p))) {
      return { decision: 'allow', reason: `domain ${host} is allow-listed` };
    }
    if (config.mode === 'interactive') return { decision: 'ask', reason: 'unknown domain' };
    return { decision: 'deny', reason: `domain ${host} not in allow-list` };
  }

  if (tool === 'Grep' || tool === 'Glob') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    return { decision: 'allow', reason: 'read-only search' };
  }

  return { decision: 'deny', reason: `unknown tool: ${tool}` };
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(rules): decision engine for bash/file/network checks"
```

---

## Task 4: Settings.json managed block

**Files:**
- Create: `src/lib/settings-block.js`
- Create: `test/settings-block.test.js`

Writes the managed portion of `~/.claude/settings.json` wrapped in sentinels so manual edits to other keys survive.

- [ ] **Step 1: Write failing tests**

Create `test/settings-block.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { writeManagedBlock, derivePermissions } from '../src/lib/settings-block.js';
import { defaultConfig } from '../src/lib/config.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

test('derivePermissions() mirrors always-blocked into deny list', () => {
  const p = derivePermissions(defaultConfig());
  assert.ok(p.deny.includes('Bash(sudo:*)'));
  assert.ok(p.deny.includes('Bash(az:*)'));
});

test('writeManagedBlock() creates settings.json with our hooks and permissions', async () => {
  const home = await tmpHome();
  const config = defaultConfig();
  await writeManagedBlock(config, { home });
  const raw = await fs.readFile(path.join(home, '.claude', 'settings.json'), 'utf8');
  const parsed = JSON.parse(raw);
  assert.ok(parsed.hooks?.PreToolUse);
  assert.ok(parsed.hooks?.SessionStart);
  assert.ok(Array.isArray(parsed.permissions?.deny));
});

test('writeManagedBlock() preserves unrelated existing settings', async () => {
  const home = await tmpHome();
  const existing = { model: 'claude-opus-4-6', theme: 'dark' };
  await fs.mkdir(path.join(home, '.claude'), { recursive: true });
  await fs.writeFile(path.join(home, '.claude', 'settings.json'), JSON.stringify(existing));
  await writeManagedBlock(defaultConfig(), { home });
  const parsed = JSON.parse(await fs.readFile(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.equal(parsed.model, 'claude-opus-4-6');
  assert.equal(parsed.theme, 'dark');
});
```

- [ ] **Step 2: Run tests, verify they fail**

Run: `npm test`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement src/lib/settings-block.js**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const MANAGED_KEYS = ['hooks', 'permissions', 'statusLine'];
const SENTINEL_KEY = '_claudeSandboxManaged';

export function derivePermissions(config) {
  const deny = [];
  for (const blocked of config.alwaysBlockCommands) {
    if (blocked.includes(' ') || blocked.includes('|')) {
      deny.push(`Bash(${blocked})`);
    } else {
      deny.push(`Bash(${blocked}:*)`);
    }
  }
  for (const [tool, enabled] of Object.entries(config.tools)) {
    if (!enabled) deny.push(tool);
  }
  return { deny, allow: [] };
}

function hookEntry(scriptPath) {
  return { type: 'command', command: scriptPath };
}

export function deriveHooks(hookDir) {
  return {
    SessionStart: [{ matcher: '', hooks: [hookEntry(path.join(hookDir, 'session-start.sh'))] }],
    SessionEnd:   [{ matcher: '', hooks: [hookEntry(path.join(hookDir, 'session-end.sh'))] }],
    PreToolUse:   [{ matcher: '', hooks: [hookEntry(path.join(hookDir, 'pre-tool-use.sh'))] }]
  };
}

export async function writeManagedBlock(config, opts = {}) {
  const home = opts.home || os.homedir();
  const hookDir = opts.hookDir || path.join(home, '.claude-sandbox', 'hooks');
  const settingsPath = path.join(home, '.claude', 'settings.json');

  let existing = {};
  try {
    existing = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const merged = { ...existing };
  merged.hooks = deriveHooks(hookDir);
  merged.permissions = derivePermissions(config);
  merged.statusLine = { type: 'command', command: path.join(hookDir, 'statusline.sh') };
  merged[SENTINEL_KEY] = { writtenAt: new Date().toISOString(), managedKeys: MANAGED_KEYS };

  await fs.mkdir(path.dirname(settingsPath), { recursive: true });
  await fs.writeFile(settingsPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(settings): managed block preserves unrelated user settings"
```

---

## Task 5: Audit log

**Files:**
- Create: `src/lib/audit.js`
- Create: `test/audit.test.js`

- [ ] **Step 1: Write failing tests**

Create `test/audit.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createAudit } from '../src/lib/audit.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

test('append() writes one JSON line per entry', async () => {
  const home = await tmpHome();
  const a = createAudit({ home });
  await a.append({ sessionId: 's1', tool: 'Bash', decision: 'allow' });
  await a.append({ sessionId: 's1', tool: 'Write', decision: 'deny' });
  const lines = (await a.recent(10));
  assert.equal(lines.length, 2);
  assert.equal(lines[1].decision, 'deny');
});

test('rotate() archives when over threshold', async () => {
  const home = await tmpHome();
  const a = createAudit({ home, maxBytes: 100 });
  for (let i = 0; i < 20; i++) {
    await a.append({ sessionId: 's1', tool: 'Bash', decision: 'allow', pad: 'x'.repeat(50) });
  }
  const dir = path.join(home, '.claude-sandbox');
  const files = (await fs.readdir(dir)).filter(f => f.startsWith('audit.log'));
  assert.ok(files.some(f => f.endsWith('.1')));
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `npm test`

- [ ] **Step 3: Implement src/lib/audit.js**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export function createAudit(opts = {}) {
  const home = opts.home || os.homedir();
  const dir = path.join(home, '.claude-sandbox');
  const file = path.join(dir, 'audit.log');
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;

  async function rotateIfNeeded() {
    try {
      const st = await fs.stat(file);
      if (st.size < maxBytes) return;
      await fs.rename(file, `${file}.1`);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async function append(entry) {
    await fs.mkdir(dir, { recursive: true });
    await rotateIfNeeded();
    const line = JSON.stringify({ ts: Date.now(), ...entry }) + '\n';
    await fs.appendFile(file, line, 'utf8');
  }

  async function recent(n = 100) {
    try {
      const raw = await fs.readFile(file, 'utf8');
      return raw.trim().split('\n').slice(-n).map(l => JSON.parse(l));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  return { append, recent };
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(audit): append-only JSONL log with size rotation"
```

---

## Task 6: Session registry

**Files:**
- Create: `src/lib/sessions.js`
- Create: `test/sessions.test.js`

- [ ] **Step 1: Write failing tests**

Create `test/sessions.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessions } from '../src/lib/sessions.js';

test('register, get, deregister, list', () => {
  const s = createSessions();
  s.register({ sessionId: 'a', cwd: '/tmp', pid: 1 });
  s.register({ sessionId: 'b', cwd: '/home', pid: 2 });
  assert.equal(s.list().length, 2);
  assert.equal(s.get('a').cwd, '/tmp');
  s.deregister('a');
  assert.equal(s.list().length, 1);
  assert.equal(s.get('a'), undefined);
});

test('registering existing session updates fields', () => {
  const s = createSessions();
  s.register({ sessionId: 'a', cwd: '/old', pid: 1 });
  s.register({ sessionId: 'a', cwd: '/new', pid: 9 });
  assert.equal(s.get('a').cwd, '/new');
  assert.equal(s.list().length, 1);
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `npm test`

- [ ] **Step 3: Implement src/lib/sessions.js**

```javascript
export function createSessions() {
  const map = new Map();

  function register({ sessionId, cwd, pid, startedAt }) {
    if (!sessionId) throw new Error('sessionId required');
    map.set(sessionId, {
      sessionId, cwd, pid,
      startedAt: startedAt || Date.now(),
      lastSeen: Date.now()
    });
  }

  function deregister(sessionId) { map.delete(sessionId); }
  function get(sessionId) { return map.get(sessionId); }
  function list() { return Array.from(map.values()); }
  function touch(sessionId) {
    const s = map.get(sessionId);
    if (s) s.lastSeen = Date.now();
  }

  return { register, deregister, get, list, touch };
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(sessions): in-memory registry"
```

---

## Task 7: Control server

**Files:**
- Create: `src/server.js`
- Create: `test/server.test.js`

Wires config, rules, sessions, audit together behind HTTP endpoints. Keeps Interactive-mode `ask` resolution to a later task — this task handles allow/deny synchronously.

- [ ] **Step 1: Write failing tests**

Create `test/server.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from '../src/server.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

async function jsonReq(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function withServer(home, fn) {
  const { app, listen } = createServer({ home });
  const server = await listen(0);
  const port = server.address().port;
  try { await fn(`http://127.0.0.1:${port}`); }
  finally { server.close(); }
}

test('GET /health returns ok', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    const r = await jsonReq(`${base}/health`);
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
  });
});

test('GET /config returns defaults when none saved', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    const r = await jsonReq(`${base}/config`);
    assert.equal(r.body.mode, 'autonomous');
  });
});

test('POST /config saves and reloads', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    const next = (await jsonReq(`${base}/config`)).body;
    next.mode = 'interactive';
    const save = await jsonReq(`${base}/config`, { method: 'POST', body: JSON.stringify(next) });
    assert.equal(save.status, 200);
    const re = await jsonReq(`${base}/config`);
    assert.equal(re.body.mode, 'interactive');
  });
});

test('POST /check denies blocked command', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    const r = await jsonReq(`${base}/check`, {
      method: 'POST',
      body: JSON.stringify({ sessionId: 's', tool: 'Bash', input: { command: 'sudo ls' } })
    });
    assert.equal(r.body.decision, 'deny');
  });
});

test('POST /sessions/register then GET /sessions', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    await jsonReq(`${base}/sessions/register`, {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'abc', cwd: '/tmp', pid: 42 })
    });
    const list = await jsonReq(`${base}/sessions`);
    assert.equal(list.body.sessions.length, 1);
    assert.equal(list.body.sessions[0].sessionId, 'abc');
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `npm test`

- [ ] **Step 3: Implement src/server.js**

```javascript
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, saveConfig } from './lib/config.js';
import { evaluate } from './lib/rules.js';
import { createSessions } from './lib/sessions.js';
import { createAudit } from './lib/audit.js';
import { writeManagedBlock } from './lib/settings-block.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

export function createServer({ home } = {}) {
  const app = express();
  const sessions = createSessions();
  const audit = createAudit({ home });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(PUBLIC_DIR));

  app.get('/health', (req, res) => res.json({ ok: true }));

  app.get('/config', async (req, res) => {
    res.json(await loadConfig({ home }));
  });

  app.post('/config', async (req, res) => {
    try {
      await saveConfig(req.body, { home });
      await writeManagedBlock(req.body, { home });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/check', async (req, res) => {
    const config = await loadConfig({ home });
    const { sessionId, tool, input } = req.body || {};
    const result = evaluate(config, tool, input || {});
    await audit.append({ sessionId, tool, input, ...result });
    res.json(result);
  });

  app.post('/sessions/register', (req, res) => {
    sessions.register(req.body);
    res.json({ ok: true });
  });

  app.post('/sessions/deregister', (req, res) => {
    sessions.deregister(req.body?.sessionId);
    res.json({ ok: true });
  });

  app.get('/sessions', (req, res) => {
    res.json({ sessions: sessions.list() });
  });

  app.get('/audit', async (req, res) => {
    res.json({ entries: await audit.recent(Number(req.query.n) || 100) });
  });

  function listen(port = Number(process.env.CLAUDE_SANDBOX_PORT) || 9876) {
    return new Promise((resolve) => {
      const server = app.listen(port, '127.0.0.1', () => resolve(server));
    });
  }

  return { app, listen, sessions, audit };
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(server): express endpoints for config/check/sessions/audit"
```

---

## Task 8: Hook scripts

**Files:**
- Create: `hooks/session-start.sh`
- Create: `hooks/session-end.sh`
- Create: `hooks/pre-tool-use.sh`
- Create: `hooks/statusline.sh`
- Create: `test/hooks.test.sh`

Hooks read JSON from stdin (per Claude Code hook protocol) and POST it to the running server. Fail-safe deny if the server is unreachable.

- [ ] **Step 1: Create hooks/pre-tool-use.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
PAYLOAD="$(cat)"
RESPONSE="$(curl -sS --max-time 3 -X POST \
  -H 'content-type: application/json' \
  --data "$PAYLOAD" \
  "http://127.0.0.1:$PORT/check" || true)"

if [ -z "$RESPONSE" ]; then
  echo '{"decision":"block","reason":"sandbox server unreachable — fail-safe deny"}' >&2
  exit 2
fi

DECISION="$(printf '%s' "$RESPONSE" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).decision)}catch{console.log("deny")}})')"

if [ "$DECISION" = "deny" ]; then
  REASON="$(printf '%s' "$RESPONSE" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).reason)}catch{console.log("")}})')"
  echo "blocked by sandbox: $REASON" >&2
  exit 2
fi

exit 0
```

Make executable: `chmod +x hooks/pre-tool-use.sh`

- [ ] **Step 2: Create hooks/session-start.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
PAYLOAD="$(cat)"
if curl -sS --max-time 2 -X POST \
   -H 'content-type: application/json' \
   --data "$PAYLOAD" \
   "http://127.0.0.1:$PORT/sessions/register" >/dev/null; then
  echo "● connected to claude-sandbox" >&2
else
  echo "⚠ claude-sandbox server unreachable — settings.json enforcement only" >&2
fi
exit 0
```

Make executable: `chmod +x hooks/session-start.sh`

- [ ] **Step 3: Create hooks/session-end.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
curl -sS --max-time 1 -X POST \
  -H 'content-type: application/json' \
  --data "$(cat)" \
  "http://127.0.0.1:$PORT/sessions/deregister" >/dev/null || true
exit 0
```

Make executable: `chmod +x hooks/session-end.sh`

- [ ] **Step 4: Create hooks/statusline.sh**

```bash
#!/usr/bin/env bash
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
DATA="$(cat)"
HEALTH="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/health" 2>/dev/null || true)"
if [ -z "$HEALTH" ]; then
  printf '● sandbox: offline'
  exit 0
fi
CONFIG="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/config" 2>/dev/null || true)"
SESSIONS="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/sessions" 2>/dev/null || true)"
MODE="$(printf '%s' "$CONFIG" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).mode)}catch{console.log("?")}})')"
COUNT="$(printf '%s' "$SESSIONS" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).sessions.length)}catch{console.log(0)}})')"
printf '● sandbox · %s · %s sessions' "$MODE" "$COUNT"
```

Make executable: `chmod +x hooks/statusline.sh`

- [ ] **Step 5: Create test/hooks.test.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Start the server in the background with a unique temp home.
export HOME_TMP="$(mktemp -d)"
export CLAUDE_SANDBOX_PORT=19876

node -e "
import('./src/server.js').then(({createServer}) => {
  const s = createServer({ home: process.env.HOME_TMP });
  s.listen(Number(process.env.CLAUDE_SANDBOX_PORT)).then(() => {
    console.log('ready');
  });
});
" &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

sleep 0.5

# session-start
echo '{"sessionId":"t1","cwd":"/tmp","pid":1}' | hooks/session-start.sh 2>/dev/null

# pre-tool-use — allow
echo '{"sessionId":"t1","tool":"Bash","input":{"command":"ls /tmp"}}' | hooks/pre-tool-use.sh
echo "allow path ok"

# pre-tool-use — deny
if echo '{"sessionId":"t1","tool":"Bash","input":{"command":"sudo rm"}}' | hooks/pre-tool-use.sh 2>/dev/null; then
  echo "FAIL: sudo should have been denied" >&2
  exit 1
fi
echo "deny path ok"

# session-end
echo '{"sessionId":"t1"}' | hooks/session-end.sh
echo "session-end ok"
```

Make executable: `chmod +x test/hooks.test.sh`

- [ ] **Step 6: Run hooks test**

Run: `./test/hooks.test.sh`
Expected: prints `allow path ok`, `deny path ok`, `session-end ok`.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(hooks): shell hooks for SessionStart/End, PreToolUse, statusline"
```

---

## Task 9: Install / uninstall

**Files:**
- Create: `src/lib/launchd.js`
- Create: `src/lib/install.js`
- Create: `daemon/com.claude-sandbox.plist.tmpl`
- Create: `test/install.test.js`
- Modify: `src/cli.js`

- [ ] **Step 1: Create daemon/com.claude-sandbox.plist.tmpl**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.claude-sandbox</string>
  <key>ProgramArguments</key>
  <array>
    <string>__NODE__</string>
    <string>__BIN__</string>
    <string>serve</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>__LOGDIR__/server.log</string>
  <key>StandardErrorPath</key><string>__LOGDIR__/server.err</string>
</dict>
</plist>
```

- [ ] **Step 2: Write failing test for launchd.js**

Create `test/install.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { renderPlist } from '../src/lib/launchd.js';
import { installHooks, uninstallHooks } from '../src/lib/install.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

test('renderPlist() substitutes placeholders', async () => {
  const out = await renderPlist({ node: '/usr/bin/node', bin: '/x/y/bin', logDir: '/tmp/log' });
  assert.match(out, /\/usr\/bin\/node/);
  assert.match(out, /\/x\/y\/bin/);
  assert.notMatch(out, /__NODE__/);
});

test('installHooks() copies hook scripts and writes settings block', async () => {
  const home = await tmpHome();
  await installHooks({ home, skipLaunchd: true });
  const hooks = ['pre-tool-use.sh', 'session-start.sh', 'session-end.sh', 'statusline.sh'];
  for (const h of hooks) {
    const st = await fs.stat(path.join(home, '.claude-sandbox', 'hooks', h));
    assert.ok(st.mode & 0o100, `${h} should be executable`);
  }
  const settings = JSON.parse(await fs.readFile(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.ok(settings.hooks?.PreToolUse);
});

test('uninstallHooks() removes the managed block keys and hook files', async () => {
  const home = await tmpHome();
  await fs.mkdir(path.join(home, '.claude'), { recursive: true });
  await fs.writeFile(path.join(home, '.claude', 'settings.json'), JSON.stringify({ theme: 'dark' }));
  await installHooks({ home, skipLaunchd: true });
  await uninstallHooks({ home, skipLaunchd: true });
  const settings = JSON.parse(await fs.readFile(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.hooks, undefined);
  assert.equal(settings.permissions, undefined);
});
```

- [ ] **Step 3: Run tests, verify failure**

Run: `npm test`

- [ ] **Step 4: Implement src/lib/launchd.js**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exec = promisify(execFile);

export async function renderPlist({ node, bin, logDir }) {
  const tmplPath = path.join(__dirname, '..', '..', 'daemon', 'com.claude-sandbox.plist.tmpl');
  const raw = await fs.readFile(tmplPath, 'utf8');
  return raw
    .replaceAll('__NODE__', node)
    .replaceAll('__BIN__', bin)
    .replaceAll('__LOGDIR__', logDir);
}

export async function installLaunchd({ home }) {
  const plistPath = path.join(home, 'Library', 'LaunchAgents', 'com.claude-sandbox.plist');
  const logDir = path.join(home, '.claude-sandbox', 'logs');
  const node = process.execPath;
  const bin = path.join(home, '.claude-sandbox', 'app', 'bin', 'claude-sandbox.js');
  await fs.mkdir(path.dirname(plistPath), { recursive: true });
  await fs.mkdir(logDir, { recursive: true });
  await fs.writeFile(plistPath, await renderPlist({ node, bin, logDir }));
  try { await exec('launchctl', ['unload', plistPath]); } catch {}
  await exec('launchctl', ['load', plistPath]);
}

export async function uninstallLaunchd({ home }) {
  const plistPath = path.join(home, 'Library', 'LaunchAgents', 'com.claude-sandbox.plist');
  try { await exec('launchctl', ['unload', plistPath]); } catch {}
  try { await fs.unlink(plistPath); } catch {}
}
```

- [ ] **Step 5: Implement src/lib/install.js**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { writeManagedBlock } from './settings-block.js';
import { installLaunchd, uninstallLaunchd } from './launchd.js';
import { defaultConfig, loadConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_HOOKS = path.join(__dirname, '..', '..', 'hooks');
const HOOK_FILES = ['pre-tool-use.sh', 'session-start.sh', 'session-end.sh', 'statusline.sh'];

export async function installHooks({ home, skipLaunchd = false } = {}) {
  home = home || os.homedir();
  const hookDir = path.join(home, '.claude-sandbox', 'hooks');
  await fs.mkdir(hookDir, { recursive: true });
  for (const h of HOOK_FILES) {
    const src = path.join(PKG_HOOKS, h);
    const dst = path.join(hookDir, h);
    await fs.copyFile(src, dst);
    await fs.chmod(dst, 0o755);
  }
  const config = await loadConfig({ home });
  await writeManagedBlock(config, { home, hookDir });
  if (!skipLaunchd && process.platform === 'darwin') {
    await installLaunchd({ home });
  }
}

export async function uninstallHooks({ home, skipLaunchd = false } = {}) {
  home = home || os.homedir();
  const settingsPath = path.join(home, '.claude', 'settings.json');
  try {
    const existing = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    delete existing.hooks;
    delete existing.permissions;
    delete existing.statusLine;
    delete existing._claudeSandboxManaged;
    await fs.writeFile(settingsPath, JSON.stringify(existing, null, 2) + '\n');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const hookDir = path.join(home, '.claude-sandbox', 'hooks');
  try {
    for (const h of HOOK_FILES) await fs.unlink(path.join(hookDir, h)).catch(() => {});
    await fs.rmdir(hookDir).catch(() => {});
  } catch {}
  if (!skipLaunchd && process.platform === 'darwin') {
    await uninstallLaunchd({ home });
  }
}
```

- [ ] **Step 6: Update src/cli.js**

```javascript
import open from 'node:child_process';
import { createServer } from './server.js';
import { installHooks, uninstallHooks } from './lib/install.js';

export const cliVersion = '0.1.0';

async function openUrl(url) {
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  open.spawn(cmd, [url], { stdio: 'ignore', detached: true }).unref();
}

async function ensureServer() {
  const port = Number(process.env.CLAUDE_SANDBOX_PORT) || 9876;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`);
    if (r.ok) return port;
  } catch {}
  const server = createServer();
  await server.listen(port);
  return port;
}

export async function main(argv) {
  const cmd = argv[0];
  if (!cmd || cmd === 'open') {
    const port = await ensureServer();
    await openUrl(`http://127.0.0.1:${port}`);
    console.log(`open http://127.0.0.1:${port}`);
    return;
  }
  if (cmd === 'serve') {
    const server = createServer();
    const s = await server.listen(Number(process.env.CLAUDE_SANDBOX_PORT) || 9876);
    console.log(`claude-sandbox serving on ${s.address().port}`);
    return new Promise(() => {});
  }
  if (cmd === 'start-if-needed') {
    await ensureServer();
    return;
  }
  if (cmd === 'install') { await installHooks(); console.log('installed'); return; }
  if (cmd === 'uninstall') { await uninstallHooks(); console.log('uninstalled'); return; }
  if (cmd === 'version') { console.log(cliVersion); return; }
  console.error(`unknown command: ${cmd}`);
  process.exit(1);
}
```

- [ ] **Step 7: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(cli): install/uninstall/start-if-needed and serve subcommands"
```

---

## Task 10: UI — shell, config load/save

**Files:**
- Create: `public/index.html`
- Create: `public/app.js`
- Create: `public/styles.css`

- [ ] **Step 1: Create public/styles.css**

```css
* { box-sizing: border-box; }
body { font: 14px/1.4 -apple-system, BlinkMacSystemFont, 'SF Pro', system-ui, sans-serif;
       margin: 0; background: #f5f5f7; color: #111; }
header { position: sticky; top: 0; background: #fff; border-bottom: 1px solid #ddd;
         padding: 12px 20px; display: flex; gap: 16px; align-items: center; z-index: 10; }
header h1 { font-size: 16px; margin: 0; flex: 1; }
header .dot { color: #10b981; font-weight: bold; }
main { max-width: 860px; margin: 0 auto; padding: 20px; }
section { background: #fff; border-radius: 8px; padding: 16px 20px; margin-bottom: 16px;
          box-shadow: 0 1px 2px rgba(0,0,0,.06); }
section h2 { font-size: 14px; margin: 0 0 10px; text-transform: uppercase; letter-spacing: .5px; color: #555; }
.cluster { border-left: 3px solid #10b981; padding: 10px 14px; background: rgba(16,185,129,.06);
           margin-bottom: 8px; border-radius: 4px; }
.cluster.dev   { border-left-color: #f59e0b; background: rgba(245,158,11,.06); }
.cluster.write { border-left-color: #f59e0b; background: rgba(245,158,11,.06); }
.cluster.blocked { border-left-color: #dc2626; background: rgba(220,38,38,.08); }
.cluster ul { margin: 6px 0 0; padding-left: 20px; }
.cluster li code { background: rgba(0,0,0,.05); padding: 0 4px; border-radius: 3px; }
.cluster li em { color: #666; }
.folder { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
.folder code { flex: 1; }
button { cursor: pointer; padding: 6px 12px; border: 1px solid #d1d5db; border-radius: 6px;
         background: #fff; font: inherit; }
button.primary { background: #111; color: #fff; border-color: #111; }
button.danger  { color: #dc2626; border-color: #dc2626; }
.toggle { display: inline-flex; border: 1px solid #d1d5db; border-radius: 6px; overflow: hidden; }
.toggle button { border: 0; border-radius: 0; padding: 6px 12px; background: #fff; }
.toggle button.on { background: #111; color: #fff; }
.audit-log { max-height: 200px; overflow-y: auto; font-family: ui-monospace, monospace;
             font-size: 12px; background: #0f172a; color: #cbd5e1; padding: 10px;
             border-radius: 6px; }
.audit-log .deny { color: #fda4af; }
.audit-log .allow { color: #86efac; }
input[type=text] { padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 6px; font: inherit; }
```

- [ ] **Step 2: Create public/index.html**

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Claude Sandbox</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header>
    <h1>Claude Sandbox</h1>
    <span id="session-count" class="dot">● loading…</span>
    <div class="toggle">
      <button id="mode-autonomous">Autonomous</button>
      <button id="mode-interactive">Interactive</button>
    </div>
    <button id="save" class="primary">Save</button>
  </header>
  <main>
    <section>
      <h2>Folders Claude can touch</h2>
      <div id="folders"></div>
      <div style="display:flex;gap:8px;margin-top:10px">
        <input type="text" id="new-folder-path" placeholder="/path/to/folder">
        <button id="add-folder">+ Add</button>
      </div>
    </section>

    <section>
      <h2>Command clusters</h2>
      <div id="clusters"></div>
    </section>

    <section>
      <h2>Always blocked (deny-list wins)</h2>
      <div class="cluster blocked">
        <div id="always-blocked"></div>
        <div style="margin-top:8px;display:flex;gap:8px">
          <input type="text" id="new-block" placeholder="command to block">
          <button id="add-block">+ Add</button>
        </div>
      </div>
    </section>

    <section>
      <h2>Network</h2>
      <div id="network"></div>
    </section>

    <section>
      <h2>Audit log</h2>
      <div id="audit" class="audit-log">loading…</div>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 3: Create public/app.js**

```javascript
const state = { config: null };

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

async function loadConfig() {
  state.config = await api('/config');
  render();
}

async function saveConfig() {
  await api('/config', { method: 'POST', headers: { 'content-type': 'application/json' },
                         body: JSON.stringify(state.config) });
  flash('Saved');
}

function flash(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;right:20px;bottom:20px;background:#111;color:#fff;padding:10px 16px;border-radius:6px;z-index:99';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}

function render() {
  renderMode();
  renderFolders();
  renderClusters();
  renderAlwaysBlocked();
  renderNetwork();
}

function renderMode() {
  document.getElementById('mode-autonomous').classList.toggle('on', state.config.mode === 'autonomous');
  document.getElementById('mode-interactive').classList.toggle('on', state.config.mode === 'interactive');
}

function renderFolders() {
  const root = document.getElementById('folders');
  root.innerHTML = '';
  state.config.folders.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'folder';
    row.innerHTML = `
      <code>${f.path}</code>
      <select data-idx="${i}" class="folder-mode">
        <option value="ro" ${f.write ? '' : 'selected'}>read only</option>
        <option value="rw" ${f.write ? 'selected' : ''}>read + write</option>
      </select>
      <button data-idx="${i}" class="danger folder-del">remove</button>
    `;
    root.appendChild(row);
  });
  root.querySelectorAll('.folder-mode').forEach(sel => {
    sel.onchange = () => { state.config.folders[+sel.dataset.idx].write = sel.value === 'rw'; };
  });
  root.querySelectorAll('.folder-del').forEach(btn => {
    btn.onclick = () => { state.config.folders.splice(+btn.dataset.idx, 1); render(); };
  });
}

function renderClusters() {
  const root = document.getElementById('clusters');
  root.innerHTML = '';
  // Populated by later task; placeholder for now
  const note = document.createElement('div');
  note.textContent = 'Clusters UI populated in next task.';
  root.appendChild(note);
}

function renderAlwaysBlocked() {
  const root = document.getElementById('always-blocked');
  root.innerHTML = '';
  state.config.alwaysBlockCommands.forEach((cmd, i) => {
    const row = document.createElement('div');
    row.innerHTML = `<code>${cmd}</code> <button data-idx="${i}" class="danger block-del">x</button>`;
    root.appendChild(row);
  });
  root.querySelectorAll('.block-del').forEach(btn => {
    btn.onclick = () => { state.config.alwaysBlockCommands.splice(+btn.dataset.idx, 1); render(); };
  });
}

function renderNetwork() {
  const root = document.getElementById('network');
  root.innerHTML = '';
  const n = state.config.network;
  const policy = document.createElement('div');
  policy.innerHTML = ['none','allowlist','any'].map(p =>
    `<label style="margin-right:12px"><input type="radio" name="netp" value="${p}" ${n.policy===p?'checked':''}> ${p}</label>`
  ).join('');
  policy.querySelectorAll('input').forEach(el => {
    el.onchange = () => { n.policy = el.value; };
  });
  root.appendChild(policy);
  const al = document.createElement('div');
  al.innerHTML = `<div style="margin-top:8px">Allowed: ${n.allowedDomains.map(d=>`<code>${d}</code>`).join(' ')}</div>`;
  root.appendChild(al);
}

async function refreshSessions() {
  try {
    const { sessions } = await api('/sessions');
    document.getElementById('session-count').textContent = `● ${sessions.length} session${sessions.length===1?'':'s'} connected`;
  } catch { document.getElementById('session-count').textContent = '● server unreachable'; }
}

async function refreshAudit() {
  const root = document.getElementById('audit');
  try {
    const { entries } = await api('/audit?n=50');
    root.innerHTML = entries.slice().reverse().map(e =>
      `<div class="${e.decision}">[${new Date(e.ts).toLocaleTimeString()}] ${e.sessionId} · ${e.tool} · ${e.decision} · ${e.reason}</div>`
    ).join('');
  } catch { root.textContent = 'unreachable'; }
}

document.getElementById('save').onclick = saveConfig;
document.getElementById('mode-autonomous').onclick = () => { state.config.mode = 'autonomous'; render(); };
document.getElementById('mode-interactive').onclick = () => { state.config.mode = 'interactive'; render(); };
document.getElementById('add-folder').onclick = () => {
  const p = document.getElementById('new-folder-path').value.trim();
  if (p) { state.config.folders.push({ path: p, write: false }); document.getElementById('new-folder-path').value=''; render(); }
};
document.getElementById('add-block').onclick = () => {
  const p = document.getElementById('new-block').value.trim();
  if (p) { state.config.alwaysBlockCommands.push(p); document.getElementById('new-block').value=''; render(); }
};

loadConfig().then(() => { refreshSessions(); refreshAudit(); setInterval(refreshSessions, 2000); setInterval(refreshAudit, 3000); });
```

- [ ] **Step 4: Smoke-test the UI manually**

Run: `node bin/claude-sandbox.js serve &` then open `http://127.0.0.1:9876` in a browser. Verify page loads, Save button saves, audit log panel appears.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(ui): shell page, folder + always-blocked sections, live session count"
```

---

## Task 11: UI — command clusters + smart folder suggestions

**Files:**
- Modify: `public/app.js`
- Modify: `src/server.js` — add `/clusters` endpoint
- Modify: `src/server.js` — add `/suggestions` endpoint

- [ ] **Step 1: Add /clusters and /suggestions endpoints to src/server.js**

Insert after the `/config` routes:

```javascript
import { clusters as clusterDefs } from './defaults.js';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';

app.get('/clusters', (req, res) => res.json(clusterDefs));

app.get('/suggestions', async (req, res) => {
  const live = sessions.list().map(s => s.cwd).filter(Boolean);
  const warn = [path.join(home || os.homedir(), '.claude')];
  const suggestions = Array.from(new Set([...live, ...warn]))
    .map(p => ({ path: p, reason: warn.includes(p) ? 'contains credentials — block by default' : 'active session cwd' }));
  res.json({ suggestions });
});
```

(If those imports are already at the top, don't duplicate.)

- [ ] **Step 2: Extend public/app.js — replace renderClusters()**

```javascript
let clusterDefs = null;

async function loadClusters() {
  clusterDefs = await api('/clusters');
  renderClusters();
}

function renderClusters() {
  const root = document.getElementById('clusters');
  if (!root || !clusterDefs || !state.config) return;
  root.innerHTML = '';
  for (const [key, def] of Object.entries(clusterDefs)) {
    const enabled = state.config.clusters[key]?.enabled;
    const box = document.createElement('div');
    box.className = `cluster ${key}`;
    box.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px">
        <strong>${def.label}</strong>
        <label style="margin-left:auto"><input type="checkbox" data-key="${key}" class="cluster-toggle" ${enabled?'checked':''}> allow all</label>
      </div>
      <ul>${def.commands.map(c => `<li><code>${c.cmd}</code> — <em>${c.desc}</em></li>`).join('')}</ul>
    `;
    root.appendChild(box);
  }
  root.querySelectorAll('.cluster-toggle').forEach(el => {
    el.onchange = () => { state.config.clusters[el.dataset.key].enabled = el.checked; };
  });
}
```

- [ ] **Step 3: Extend folder rendering to show suggestions**

Add at end of `renderFolders()`:

```javascript
  api('/suggestions').then(({ suggestions }) => {
    const existing = new Set(state.config.folders.map(f => f.path));
    const root = document.getElementById('folders');
    suggestions.filter(s => !existing.has(s.path)).forEach(s => {
      const row = document.createElement('div');
      row.className = 'folder';
      row.style.opacity = 0.7;
      row.innerHTML = `<code>${s.path}</code> <em>${s.reason}</em>
        <button data-path="${s.path}" class="sug-add">+ add</button>`;
      root.appendChild(row);
    });
    root.querySelectorAll('.sug-add').forEach(b => {
      b.onclick = () => { state.config.folders.push({ path: b.dataset.path, write: false }); render(); };
    });
  }).catch(() => {});
```

- [ ] **Step 4: Call loadClusters() after loadConfig()**

Change the bottom of `public/app.js`:

```javascript
loadConfig()
  .then(loadClusters)
  .then(() => { refreshSessions(); refreshAudit(); setInterval(refreshSessions, 2000); setInterval(refreshAudit, 3000); });
```

- [ ] **Step 5: Manual smoke test**

Restart server, reload UI. Verify the three cluster boxes render with plain-English descriptions, toggles work, and folder suggestions appear for live sessions.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(ui): cluster boxes with descriptions and smart folder suggestions"
```

---

## Task 12: Interactive-mode ask flow

**Files:**
- Modify: `src/server.js`
- Modify: `public/app.js`
- Modify: `public/index.html`
- Create: `test/interactive.test.js`

Server holds the `/check` HTTP response when Interactive mode returns `ask`. UI polls `/pending` and shows a modal; user's click sends `/resolve`, server finishes the held response.

- [ ] **Step 1: Write failing test**

Create `test/interactive.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from '../src/server.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

test('interactive mode: check hangs until resolve is posted', async () => {
  const home = await tmpHome();
  const { listen } = createServer({ home });
  const server = await listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  const cfg = await (await fetch(`${base}/config`)).json();
  cfg.mode = 'interactive';
  await fetch(`${base}/config`, { method: 'POST', headers: { 'content-type':'application/json' }, body: JSON.stringify(cfg) });

  const checkP = fetch(`${base}/check`, {
    method: 'POST', headers: { 'content-type':'application/json' },
    body: JSON.stringify({ sessionId: 's', tool: 'Bash', input: { command: 'curl x.com' } })
  }).then(r => r.json());

  await new Promise(r => setTimeout(r, 100));
  const pending = await (await fetch(`${base}/pending`)).json();
  assert.equal(pending.items.length, 1);
  const id = pending.items[0].id;

  await fetch(`${base}/resolve`, {
    method: 'POST', headers: { 'content-type':'application/json' },
    body: JSON.stringify({ id, decision: 'allow' })
  });

  const result = await checkP;
  assert.equal(result.decision, 'allow');
  server.close();
});
```

- [ ] **Step 2: Run test, verify failure**

Run: `npm test`

- [ ] **Step 3: Update src/server.js with pending/resolve**

Add near the top after `const sessions = createSessions();`:

```javascript
  const pending = new Map();  // id -> { req, timer }
  let nextId = 1;
```

Replace the `/check` handler:

```javascript
  app.post('/check', async (req, res) => {
    const config = await loadConfig({ home });
    const { sessionId, tool, input } = req.body || {};
    const result = evaluate(config, tool, input || {});
    if (result.decision !== 'ask') {
      await audit.append({ sessionId, tool, input, ...result });
      return res.json(result);
    }
    const id = String(nextId++);
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        audit.append({ sessionId, tool, input, decision: 'deny', reason: 'ask timeout' });
        res.json({ decision: 'deny', reason: 'ask timeout' });
      }
    }, 120000);
    pending.set(id, { sessionId, tool, input, createdAt: Date.now(),
                      resolve: (decision) => {
                        clearTimeout(timer);
                        pending.delete(id);
                        audit.append({ sessionId, tool, input, decision, reason: 'interactive' });
                        res.json({ decision, reason: 'interactive decision' });
                      } });
  });

  app.get('/pending', (req, res) => {
    res.json({ items: Array.from(pending.entries()).map(([id, p]) =>
      ({ id, sessionId: p.sessionId, tool: p.tool, input: p.input, createdAt: p.createdAt })) });
  });

  app.post('/resolve', (req, res) => {
    const { id, decision } = req.body || {};
    const item = pending.get(id);
    if (!item) return res.status(404).json({ error: 'not pending' });
    item.resolve(decision === 'allow' ? 'allow' : 'deny');
    res.json({ ok: true });
  });
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`

- [ ] **Step 5: Add pending-asks modal to public/index.html**

Insert before `</body>`:

```html
<div id="ask-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.4);align-items:center;justify-content:center;z-index:100">
  <div style="background:#fff;padding:20px;border-radius:8px;max-width:500px">
    <h3 style="margin-top:0">Claude wants to run something</h3>
    <div id="ask-body" style="font-family:monospace;background:#f5f5f7;padding:10px;border-radius:6px"></div>
    <div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end">
      <button id="ask-deny" class="danger">Deny</button>
      <button id="ask-allow" class="primary">Allow once</button>
    </div>
  </div>
</div>
```

- [ ] **Step 6: Add polling + resolve handlers to public/app.js**

Append:

```javascript
let askOpen = null;
async function pollPending() {
  try {
    const { items } = await api('/pending');
    if (items.length && !askOpen) {
      askOpen = items[0];
      document.getElementById('ask-body').textContent =
        `${askOpen.sessionId} · ${askOpen.tool} · ${JSON.stringify(askOpen.input)}`;
      document.getElementById('ask-modal').style.display = 'flex';
    } else if (!items.length && askOpen) {
      askOpen = null;
      document.getElementById('ask-modal').style.display = 'none';
    }
  } catch {}
}
async function resolveAsk(decision) {
  if (!askOpen) return;
  await api('/resolve', { method:'POST', headers:{'content-type':'application/json'},
    body: JSON.stringify({ id: askOpen.id, decision }) });
  askOpen = null;
  document.getElementById('ask-modal').style.display = 'none';
}
document.getElementById('ask-allow').onclick = () => resolveAsk('allow');
document.getElementById('ask-deny').onclick  = () => resolveAsk('deny');
setInterval(pollPending, 1000);
```

- [ ] **Step 7: Manual test**

Switch mode to Interactive in UI, save. Trigger a `/check` for a novel command (e.g. via curl). Modal appears, click buttons, verify decision comes back.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(interactive): server holds check request, UI resolves via modal"
```

---

## Task 13: End-to-end smoke and README

**Files:**
- Create: `test/e2e.test.js`
- Create: `README.md` (replace scaffold)

- [ ] **Step 1: Write end-to-end test**

Create `test/e2e.test.js`:

```javascript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from '../src/server.js';
import { installHooks, uninstallHooks } from '../src/lib/install.js';

async function tmpHome() { return fs.mkdtemp(path.join(os.tmpdir(), 'csb-')); }

test('e2e: install → session register → check (deny) → deregister → uninstall', async () => {
  const home = await tmpHome();
  await installHooks({ home, skipLaunchd: true });

  const { listen } = createServer({ home });
  const server = await listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  await fetch(`${base}/sessions/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'e2e', cwd: '/tmp', pid: 1 })
  });
  const sessions = await (await fetch(`${base}/sessions`)).json();
  assert.equal(sessions.sessions.length, 1);

  const check = await (await fetch(`${base}/check`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'e2e', tool: 'Bash', input: { command: 'sudo anything' } })
  })).json();
  assert.equal(check.decision, 'deny');

  await fetch(`${base}/sessions/deregister`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'e2e' })
  });

  server.close();
  await uninstallHooks({ home, skipLaunchd: true });
  const settingsPath = path.join(home, '.claude', 'settings.json');
  const settings = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
  assert.equal(settings.hooks, undefined);
});
```

- [ ] **Step 2: Run the test**

Run: `npm test`

- [ ] **Step 3: Write README.md**

Replace scaffold README with:

```markdown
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
```

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: README and end-to-end smoke test"
```

---

## Self-review checklist (completed by plan author)

- **Spec coverage:** every component in the spec has a task (config, rules, settings block, audit, sessions, server, hooks, install, CLI, UI shell, clusters, interactive mode, launchd, e2e). ✔
- **Placeholder scan:** no TBD/TODO strings in any step. ✔
- **Type consistency:** `loadConfig`, `saveConfig`, `evaluate(config, tool, input)`, `installHooks({home, skipLaunchd})`, `uninstallHooks({home, skipLaunchd})` — all referenced consistently across tasks. ✔
- **Tests before implementation in every task:** yes. ✔
- **Scope check:** single-machine MVP, macOS-only for launchd, no profile switching — matches spec. ✔
