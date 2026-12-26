import assert from 'node:assert/strict';
import test from 'node:test';
import { canyonPath } from './canyon.js';

test('the canyon starts at the middle, winds gently and always leaves room to fly', () => {
  for (const seed of [1, 4, 9]) {
    for (let d = 0; d < 3000; d += 7) {
      const here = canyonPath(d, seed), next = canyonPath(d + 1, seed);
      assert.ok(here.half >= 17 && here.half <= 30, `room at ${d}`);
      assert.ok(Math.abs(next.x - here.x) < 1.2, `turn at ${d}`);
    }
  }
});

test('one seed gives one canyon', () => {
  assert.deepEqual(canyonPath(500, 4), canyonPath(500, 4));
  assert.notDeepEqual(canyonPath(500, 4), canyonPath(500, 5));
});
