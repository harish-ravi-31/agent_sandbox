import open from 'node:child_process';
import { createServer } from './server.js';
import { installHooks, uninstallHooks } from './lib/install.js';

export const cliVersion = '0.1.0';

async function openUrl(url) {
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  open.spawn(cmd, [url], { stdio: 'ignore', detached: true }).unref();
}

async function ensureServer() {
  const port = Number(process.env.CLAUDE_SANDBOX_PORT) || 9876;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`);
    if (r.ok) return port;
  } catch {}
  const server = createServer();
  await server.listen(port);
  return port;
}

export async function main(argv) {
  const cmd = argv[0];
  if (!cmd || cmd === 'open') {
    const port = await ensureServer();
    await openUrl(`http://127.0.0.1:${port}`);
    console.log(`open http://127.0.0.1:${port}`);
    return;
  }
  if (cmd === 'serve') {
    const server = createServer();
    const s = await server.listen(Number(process.env.CLAUDE_SANDBOX_PORT) || 9876);
    console.log(`claude-sandbox serving on ${s.address().port}`);
    return new Promise(() => {});
  }
  if (cmd === 'start-if-needed') {
    await ensureServer();
    return;
  }
  if (cmd === 'install') { await installHooks(); console.log('installed'); return; }
  if (cmd === 'uninstall') { await uninstallHooks(); console.log('uninstalled'); return; }
  if (cmd === 'version') { console.log(cliVersion); return; }
  console.error(`unknown command: ${cmd}`);
  process.exit(1);
}
