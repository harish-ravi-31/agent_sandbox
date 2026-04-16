import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessions } from '../src/lib/sessions.js';

test('register, get, deregister, list', () => {
  const s = createSessions();
  s.register({ sessionId: 'a', cwd: '/tmp', pid: 1 });
  s.register({ sessionId: 'b', cwd: '/home', pid: 2 });
  assert.equal(s.list().length, 2);
  assert.equal(s.get('a').cwd, '/tmp');
  s.deregister('a');
  assert.equal(s.list().length, 1);
  assert.equal(s.get('a'), undefined);
});

test('registering existing session updates fields', () => {
  const s = createSessions();
  s.register({ sessionId: 'a', cwd: '/old', pid: 1 });
  s.register({ sessionId: 'a', cwd: '/new', pid: 9 });
  assert.equal(s.get('a').cwd, '/new');
  assert.equal(s.list().length, 1);
});
