import path from 'node:path';
import { clusters } from '../defaults.js';

function startsWithAny(cmd, prefixes) {
  return prefixes.some(p => cmd === p || cmd.startsWith(p + ' '));
}

function matchesAlwaysBlocked(cmd, blocked) {
  for (const b of blocked) {
    if (b.includes('|') || b.includes('-rf')) {
      if (cmd.includes(b)) return b;
    } else if (cmd === b || cmd.startsWith(b + ' ')) {
      return b;
    }
  }
  return null;
}

function clusterContaining(cmd) {
  for (const [name, def] of Object.entries(clusters)) {
    const prefixes = def.commands.map(c => c.cmd);
    if (startsWithAny(cmd, prefixes)) return name;
  }
  return null;
}

function isUnderPath(target, base) {
  const rel = path.relative(base, target);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) || target === base;
}

function domainMatches(host, pattern) {
  if (pattern.startsWith('*.')) {
    const suffix = pattern.slice(1);
    return host.endsWith(suffix);
  }
  return host === pattern;
}

function urlHost(url) {
  try { return new URL(url).hostname; } catch { return null; }
}

export function evaluate(config, tool, input) {
  if (tool === 'Bash') {
    const cmd = (input.command || '').trim();
    const blocked = matchesAlwaysBlocked(cmd, config.alwaysBlockCommands);
    if (blocked) return { decision: 'deny', reason: `always blocked: ${blocked}` };

    if (startsWithAny(cmd, config.extraAllowCommands || [])) {
      return { decision: 'allow', reason: 'extraAllowCommands match' };
    }

    const cluster = clusterContaining(cmd);
    if (cluster && config.clusters[cluster]?.enabled) {
      return { decision: 'allow', reason: `cluster/${cluster}` };
    }
    if (cluster) {
      return { decision: 'deny', reason: `cluster/${cluster} is disabled` };
    }

    if (config.mode === 'interactive') {
      return { decision: 'ask', reason: 'unknown command — asking user' };
    }
    return { decision: 'deny', reason: 'not in any allow-list' };
  }

  if (tool === 'Read' || tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    const target = input.file_path;
    if (!target) return { decision: 'deny', reason: 'missing file_path' };
    const needsWrite = tool !== 'Read';
    const match = config.folders.find(f => isUnderPath(target, f.path));
    if (!match) return { decision: 'deny', reason: 'outside allowed folders' };
    if (needsWrite && !match.write) {
      return { decision: 'deny', reason: `folder ${match.path} is read-only` };
    }
    return { decision: 'allow', reason: `folder ${match.path}` };
  }

  if (tool === 'WebFetch' || tool === 'WebSearch') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    const host = urlHost(input.url);
    if (!host) return { decision: 'deny', reason: 'invalid url' };
    if (config.network.blockedDomains.some(p => domainMatches(host, p))) {
      return { decision: 'deny', reason: `domain ${host} is blocked` };
    }
    if (config.network.policy === 'any') return { decision: 'allow', reason: 'network policy: any' };
    if (config.network.policy === 'none') return { decision: 'deny', reason: 'network policy: none' };
    if (config.network.allowedDomains.some(p => domainMatches(host, p))) {
      return { decision: 'allow', reason: `domain ${host} is allow-listed` };
    }
    if (config.mode === 'interactive') return { decision: 'ask', reason: 'unknown domain' };
    return { decision: 'deny', reason: `domain ${host} not in allow-list` };
  }

  if (tool === 'Grep' || tool === 'Glob') {
    if (!config.tools[tool]) return { decision: 'deny', reason: `tool ${tool} is disabled` };
    return { decision: 'allow', reason: 'read-only search' };
  }

  return { decision: 'deny', reason: `unknown tool: ${tool}` };
}
