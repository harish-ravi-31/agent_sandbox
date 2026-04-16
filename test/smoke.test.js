import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cliVersion } from '../src/cli.js';

test('cli exports a version string', () => {
  assert.equal(typeof cliVersion, 'string');
  assert.match(cliVersion, /^\d+\.\d+\.\d+$/);
});
