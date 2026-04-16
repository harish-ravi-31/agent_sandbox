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
