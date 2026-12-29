import assert from 'node:assert/strict';
import test from 'node:test';
import { FX_KINDS, fxBlurShift, fxBolt, fxFlight, fxNoiseVolume, fxRandom } from './effects.js';

test('a bolt keeps its ends, has the asked detail and is the same for the same seed', () => {
  const path = fxBolt([0, 8, 0], [1, 0, 2], { depth: 5, seed: 4 });
  assert.equal(path.length, 33);
  assert.deepEqual(path[0], [0, 8, 0]);
  assert.deepEqual(path.at(-1), [1, 0, 2]);
  assert.deepEqual(path, fxBolt([0, 8, 0], [1, 0, 2], { depth: 5, seed: 4 }));
  assert.notDeepEqual(path, fxBolt([0, 8, 0], [1, 0, 2], { depth: 5, seed: 5 }));
  // It wanders, but stays near its line.
  assert.ok(path.every((p) => Math.abs(p[0] - p[2] / 2) < 5));
});

test('a thrown speck starts where it was thrown, slows with drag and falls', () => {
  assert.deepEqual(fxFlight([1, 2, 3], [5, 5, 0], 0), [1, 2, 3]);
  const half = fxFlight([0, 0, 0], [10, 0, 0], 0.5)[0], whole = fxFlight([0, 0, 0], [10, 0, 0], 1)[0];
  assert.ok(half > 0 && whole > half && whole - half < half);
  assert.ok(fxFlight([0, 0, 0], [0, 0, 0], 2)[1] < -5);
});

test('the noise volume is repeatable, uses its whole range and joins up at its edges', () => {
  const n = 16, a = fxNoiseVolume(n, 3);
  assert.equal(a.length, n * n * n * 2);
  assert.deepEqual(a, fxNoiseVolume(n, 3));
  assert.equal(Math.min(...a), 0);
  assert.equal(Math.max(...a), 255);
  let inside = 0, across = 0;
  for (let z = 0; z < n; z += 1) for (let y = 0; y < n; y += 1) {
    const at = (x: number) => a[(z * n * n + y * n + x) * 2];
    inside += Math.abs(at(8) - at(7)); across += Math.abs(at(0) - at(n - 1));
  }
  assert.ok(across < inside * 1.8);
});

test('the smear is small, capped and dropped after a cut of camera', () => {
  assert.deepEqual(fxBlurShift([0, 0], [0, 0]), [0, 0]);
  assert.ok(Math.hypot(...fxBlurShift([0, 0], [0.1, 0])) <= 0.012 + 1e-9);
  assert.deepEqual(fxBlurShift([0, 0], [1.5, 0]), [0, 0]);
});

test('every spell has a heart brighter than its edge, and numbers stay in range', () => {
  for (const look of Object.values(FX_KINDS)) assert.ok(Math.max(...look.heart) > Math.max(...look.edge));
  const luck = fxRandom(9);
  for (let i = 0; i < 100; i += 1) { const v = luck(); assert.ok(v >= 0 && v < 1); }
});
