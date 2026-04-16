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
