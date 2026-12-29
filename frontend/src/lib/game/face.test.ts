import assert from 'node:assert/strict';
import test from 'node:test';
import { visemes } from './face.js';

test('words become mouth shapes in order, over the length of the line', () => {
  const shapes = visemes('Move', 1) as Array<{ at: number; shape: string }>;
  assert.deepEqual(shapes.map((s) => s.shape), ['closed', 'round', 'lip', 'wide']);
  assert.ok(shapes[3].at < 1 && shapes[1].at > 0);
  assert.equal(visemes('', 1).length, 0);
});
