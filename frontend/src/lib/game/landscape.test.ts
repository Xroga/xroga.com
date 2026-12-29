/* eslint-disable @typescript-eslint/no-explicit-any -- the module under test is a plain script */
import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDSCAPE_LOOKS, landscapeWorld } from './landscape.js';
import { TREES } from './flora.js';

test('one call is offered, with trees that exist', () => {
  assert.equal(typeof landscapeWorld, 'function');
  for (const look of Object.values(LANDSCAPE_LOOKS) as any[]) for (const kind of look.trees) assert.ok(TREES[kind as keyof typeof TREES], kind);
});
