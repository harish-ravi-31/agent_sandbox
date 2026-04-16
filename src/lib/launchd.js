import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exec = promisify(execFile);

export async function renderPlist({ node, bin, logDir }) {
  const tmplPath = path.join(__dirname, '..', '..', 'daemon', 'com.claude-sandbox.plist.tmpl');
  const raw = await fs.readFile(tmplPath, 'utf8');
  return raw
    .replaceAll('__NODE__', node)
    .replaceAll('__BIN__', bin)
    .replaceAll('__LOGDIR__', logDir);
}

export async function installLaunchd({ home }) {
  const plistPath = path.join(home, 'Library', 'LaunchAgents', 'com.claude-sandbox.plist');
  const logDir = path.join(home, '.claude-sandbox', 'logs');
  const node = process.execPath;
  const bin = path.join(home, '.claude-sandbox', 'app', 'bin', 'claude-sandbox.js');
  await fs.mkdir(path.dirname(plistPath), { recursive: true });
  await fs.mkdir(logDir, { recursive: true });
  await fs.writeFile(plistPath, await renderPlist({ node, bin, logDir }));
  try { await exec('launchctl', ['unload', plistPath]); } catch {}
  await exec('launchctl', ['load', plistPath]);
}

export async function uninstallLaunchd({ home }) {
  const plistPath = path.join(home, 'Library', 'LaunchAgents', 'com.claude-sandbox.plist');
  try { await exec('launchctl', ['unload', plistPath]); } catch {}
  try { await fs.unlink(plistPath); } catch {}
}
