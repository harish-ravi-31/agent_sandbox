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
