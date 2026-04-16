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
