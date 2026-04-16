import express from 'express';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadConfig, saveConfig } from './lib/config.js';
import { evaluate } from './lib/rules.js';
import { createSessions } from './lib/sessions.js';
import { createAudit } from './lib/audit.js';
import { writeManagedBlock } from './lib/settings-block.js';
import { clusters as clusterDefs } from './defaults.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

export function createServer({ home } = {}) {
  const app = express();
  const sessions = createSessions();
  const audit = createAudit({ home });

  const pending = new Map();  // id -> { req, timer, resolve, sessionId, tool, input, createdAt }
  let nextId = 1;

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

  app.get('/clusters', (req, res) => res.json(clusterDefs));

  app.get('/suggestions', async (req, res) => {
    const live = sessions.list().map(s => s.cwd).filter(Boolean);
    const warnPath = path.join(home || os.homedir(), '.claude');
    const warn = [warnPath];
    const suggestions = Array.from(new Set([...live, ...warn]))
      .map(p => ({ path: p, reason: warn.includes(p) ? 'contains credentials — block by default' : 'active session cwd' }));
    res.json({ suggestions });
  });

  app.post('/check', async (req, res) => {
    const config = await loadConfig({ home });
    const body = req.body || {};
    const tool = body.tool ?? body.tool_name;
    const input = body.input ?? body.tool_input ?? {};
    const sessionId = body.sessionId ?? body.session_id;
    const result = evaluate(config, tool, input);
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
    pending.set(id, {
      sessionId, tool, input, createdAt: Date.now(),
      resolve: (decision) => {
        clearTimeout(timer);
        pending.delete(id);
        audit.append({ sessionId, tool, input, decision, reason: 'interactive' });
        res.json({ decision, reason: 'interactive decision' });
      }
    });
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

  app.post('/sessions/register', (req, res) => {
    try {
      const body = req.body || {};
      const sessionId = body.sessionId ?? body.session_id;
      sessions.register({
        sessionId,
        cwd: body.cwd,
        pid: body.pid,
        startedAt: body.startedAt
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/sessions/deregister', (req, res) => {
    const body = req.body || {};
    const sessionId = body.sessionId ?? body.session_id;
    sessions.deregister(sessionId);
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
