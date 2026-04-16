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
