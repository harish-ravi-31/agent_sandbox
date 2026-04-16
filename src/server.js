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
    const { sessionId, tool, input } = req.body || {};
    const result = evaluate(config, tool, input || {});
    await audit.append({ sessionId, tool, input, ...result });
    res.json(result);
  });

  app.post('/sessions/register', (req, res) => {
    sessions.register(req.body);
    res.json({ ok: true });
  });

  app.post('/sessions/deregister', (req, res) => {
    sessions.deregister(req.body?.sessionId);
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
