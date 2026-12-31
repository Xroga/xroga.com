import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_PLANTS } from './helpersPlants';

test('the plants library is plain script that defines the kit and keeps its licence', () => {
  const { body, names } = XROGA_PLANTS;
  assert.deepEqual(names, ['plantKit']);
  assert.equal(typeof new Function(body + '\nreturn plantKit;')(), 'function');
  assert.match(body, /MIT License[\s\S]*maxliebscher/);
  assert.doesNotMatch(body, /\bfetch\(|XMLHttpRequest|\beval\(/);
});
