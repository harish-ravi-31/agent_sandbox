import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../src/lib/config.js';
import { evaluate } from '../src/lib/rules.js';

function cfg(overrides = {}) { return { ...defaultConfig(), ...overrides }; }

test('Bash command from enabled Research cluster is allowed', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'ls /tmp' });
  assert.equal(r.decision, 'allow');
  assert.match(r.reason, /research/i);
});

test('Bash command from disabled Write cluster is denied by default', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'git commit -m x' });
  assert.equal(r.decision, 'deny');
});

test('Always-blocked command is denied even if cluster has it', () => {
  const c = cfg();
  c.extraAllowCommands.push('sudo');
  const r = evaluate(c, 'Bash', { command: 'sudo ls' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /always blocked/i);
});

test('Interactive mode returns ask for unknown bash command', () => {
  const c = cfg(); c.mode = 'interactive';
  const r = evaluate(c, 'Bash', { command: 'curl https://example.com' });
  assert.equal(r.decision, 'ask');
});

test('Autonomous mode denies unknown bash command', () => {
  const r = evaluate(cfg(), 'Bash', { command: 'curl https://example.com' });
  assert.equal(r.decision, 'deny');
});

test('Write to allowed folder is allowed', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: true });
  const r = evaluate(c, 'Write', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'allow');
});

test('Write to read-only folder is denied', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: false });
  const r = evaluate(c, 'Write', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /read-only/i);
});

test('Read from read-only folder is allowed', () => {
  const c = cfg();
  c.folders.push({ path: '/tmp/demo', write: false });
  const r = evaluate(c, 'Read', { file_path: '/tmp/demo/x.txt' });
  assert.equal(r.decision, 'allow');
});

test('Write outside any allowed folder is denied', () => {
  const r = evaluate(cfg(), 'Write', { file_path: '/var/log/evil.txt' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /outside allowed/i);
});

test('WebFetch to allowed domain is allowed when tool is enabled', () => {
  const c = cfg();
  c.tools.WebFetch = true;
  const r = evaluate(c, 'WebFetch', { url: 'https://github.com/foo' });
  assert.equal(r.decision, 'allow');
});

test('WebFetch to blocked domain is denied', () => {
  const c = cfg();
  c.tools.WebFetch = true;
  const r = evaluate(c, 'WebFetch', { url: 'https://management.azure.com/' });
  assert.equal(r.decision, 'deny');
});

test('WebFetch is denied when tool is disabled', () => {
  const r = evaluate(cfg(), 'WebFetch', { url: 'https://github.com' });
  assert.equal(r.decision, 'deny');
  assert.match(r.reason, /disabled/i);
});

test('Unknown tool is denied', () => {
  const r = evaluate(cfg(), 'SomeUnknownTool', {});
  assert.equal(r.decision, 'deny');
});
