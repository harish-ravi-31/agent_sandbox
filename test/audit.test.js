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

test('recent() tolerates corrupt lines', async () => {
  const home = await tmpHome();
  const a = createAudit({ home });
  await a.append({ sessionId: 's1', tool: 'Bash', decision: 'allow' });
  const file = path.join(home, '.claude-sandbox', 'audit.log');
  await fs.appendFile(file, 'this-is-not-json\n');
  await a.append({ sessionId: 's1', tool: 'Write', decision: 'deny' });
  const lines = await a.recent(10);
  assert.equal(lines.length, 3);
  assert.equal(lines[1].reason, 'corrupt audit line');
});
