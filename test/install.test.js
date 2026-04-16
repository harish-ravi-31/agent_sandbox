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
  assert.doesNotMatch(out, /__NODE__/);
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
