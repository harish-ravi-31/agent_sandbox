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

test('POST /check accepts snake_case from real Claude Code hooks', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    const r = await jsonReq(`${base}/check`, {
      method: 'POST',
      body: JSON.stringify({ session_id: 's', tool_name: 'Bash', tool_input: { command: 'ls /tmp' } })
    });
    assert.equal(r.body.decision, 'allow');
  });
});

test('POST /sessions/register accepts snake_case', async () => {
  const home = await tmpHome();
  await withServer(home, async (base) => {
    await jsonReq(`${base}/sessions/register`, {
      method: 'POST',
      body: JSON.stringify({ session_id: 'abc', cwd: '/tmp', pid: 42 })
    });
    const list = await jsonReq(`${base}/sessions`);
    assert.equal(list.body.sessions.length, 1);
    assert.equal(list.body.sessions[0].sessionId, 'abc');
  });
});
