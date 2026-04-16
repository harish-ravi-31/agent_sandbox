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
