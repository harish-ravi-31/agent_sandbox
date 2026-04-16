import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export function createAudit(opts = {}) {
  const home = opts.home || os.homedir();
  const dir = path.join(home, '.claude-sandbox');
  const file = path.join(dir, 'audit.log');
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;

  async function rotateIfNeeded() {
    try {
      const st = await fs.stat(file);
      if (st.size < maxBytes) return;
      await fs.rename(file, `${file}.1`);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async function append(entry) {
    await fs.mkdir(dir, { recursive: true });
    await rotateIfNeeded();
    const line = JSON.stringify({ ts: Date.now(), ...entry }) + '\n';
    await fs.appendFile(file, line, 'utf8');
  }

  async function recent(n = 100) {
    try {
      const raw = await fs.readFile(file, 'utf8');
      return raw.trim().split('\n').slice(-n).map(l => {
        try { return JSON.parse(l); }
        catch { return { ts: 0, decision: 'unknown', reason: 'corrupt audit line' }; }
      });
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  return { append, recent };
}
