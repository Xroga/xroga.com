import assert from 'node:assert/strict';
import test from 'node:test';
import { placements, ringOutline } from './craft.js';

test('a cross-section fits its width and height, rounder or squarer as asked', () => {
  for (const square of [0, 0.5, 1]) {
    const ring = ringOutline({ w: 2, h: 1, y: 0.5, square }, 64), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    assert.ok(Math.abs(Math.max(...xs) - 1) < 1e-9 && Math.abs(Math.min(...ys)) < 1e-9 && Math.abs(Math.max(...ys) - 1) < 1e-9);
  }
  // Squarer reaches further into the corner.
  assert.ok(ringOutline({ w: 2, h: 2, square: 1 }, 8)[1][0] > ringOutline({ w: 2, h: 2, square: 0 }, 8)[1][0] + 0.2);
});

test('mirrored and repeated parts land where a modeller would put them', () => {
  const wheels = placements({ at: [0.8, 0.3, 1.4], mirror: 'x', repeat: { count: 2, step: [0, 0, -2.8] } });
  assert.deepEqual(wheels.map((w) => w.at.map((v) => +v.toFixed(3))), [[0.8, 0.3, 1.4], [0.8, 0.3, -1.4], [-0.8, 0.3, 1.4], [-0.8, 0.3, -1.4]]);
  const ring = placements({ repeat: { count: 4, ring: 2 } });
  assert.deepEqual(ring.map((p) => p.at.map((v) => Math.round(v) + 0)), [[0, 0, 2], [2, 0, 0], [0, 0, -2], [-2, 0, 0]]);
  assert.equal(placements({}).length, 1);
});
