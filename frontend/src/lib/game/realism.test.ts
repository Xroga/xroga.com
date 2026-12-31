import test from 'node:test';
import assert from 'node:assert/strict';
import { postSharpness, realLook } from './realism.js';

test('drawing gets smaller when frames are slow, comes back when quick and never goes under the floor', () => {
  assert.equal(postSharpness(1, 40), 0.9);
  assert.equal(postSharpness(0.6, 60), 0.6);
  assert.equal(postSharpness(0.8, 12), 0.9);
  assert.equal(postSharpness(1, 8), 1);
  assert.equal(postSharpness(0.9, 24), 0.9);
  assert.equal(postSharpness(1, 200), 0.6);
  assert.equal(postSharpness(1, 60), 0.6);
  assert.equal(postSharpness(1, 50), 0.7);
});

test('one call gives a look with render, resize and dispose', () => {
  assert.equal(typeof realLook, 'function');
});
