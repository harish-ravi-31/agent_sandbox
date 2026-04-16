import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { writeManagedBlock } from './settings-block.js';
import { installLaunchd, uninstallLaunchd } from './launchd.js';
import { defaultConfig, loadConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_HOOKS = path.join(__dirname, '..', '..', 'hooks');
const HOOK_FILES = ['pre-tool-use.sh', 'session-start.sh', 'session-end.sh', 'statusline.sh'];

export async function installHooks({ home, skipLaunchd = false } = {}) {
  home = home || os.homedir();
  const hookDir = path.join(home, '.claude-sandbox', 'hooks');
  await fs.mkdir(hookDir, { recursive: true });
  for (const h of HOOK_FILES) {
    const src = path.join(PKG_HOOKS, h);
    const dst = path.join(hookDir, h);
    await fs.copyFile(src, dst);
    await fs.chmod(dst, 0o755);
  }
  const config = await loadConfig({ home });
  await writeManagedBlock(config, { home, hookDir });
  if (!skipLaunchd && process.platform === 'darwin') {
    await installLaunchd({ home });
  }
}

export async function uninstallHooks({ home, skipLaunchd = false } = {}) {
  home = home || os.homedir();
  const settingsPath = path.join(home, '.claude', 'settings.json');
  try {
    const existing = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    delete existing.hooks;
    delete existing.permissions;
    delete existing.statusLine;
    delete existing._claudeSandboxManaged;
    await fs.writeFile(settingsPath, JSON.stringify(existing, null, 2) + '\n');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const hookDir = path.join(home, '.claude-sandbox', 'hooks');
  try {
    for (const h of HOOK_FILES) await fs.unlink(path.join(hookDir, h)).catch(() => {});
    await fs.rmdir(hookDir).catch(() => {});
  } catch {}
  if (!skipLaunchd && process.platform === 'darwin') {
    await uninstallLaunchd({ home });
  }
}
