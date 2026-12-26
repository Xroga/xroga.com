import assert from 'node:assert/strict';
import test from 'node:test';
import { roadLoop } from './road3d.js';
import { besidePath } from './wilds.js';

test('each seed makes its own closed road, in short steps, that does not cross itself', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed += 1) {
    const points = roadLoop(seed, 1800);
    seen.add(points[10].map((v) => v.toFixed(1)).join());
    for (let i = 0; i < points.length; i += 1) {
      const next = points[(i + 1) % points.length];
      assert.ok(Math.hypot(next[0] - points[i][0], next[1] - points[i][1]) < 8, `seed ${seed}: a gap in the road`);
      for (let j = i + 40; j < points.length - (i < 40 ? 40 - i : 0); j += 4) assert.ok(Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]) > 24, `seed ${seed}: the road meets itself`);
    }
  }
  assert.ok(seen.size > 35);
});

test('roadside places stand beside the road, not on it', () => {
  const places = besidePath([[0, 0], [0, 10], [0, 20]].slice(0, 2), { from: 5, to: 9, count: 200, seed: 3 });
  for (const [x] of places) assert.ok(Math.abs(x) >= 4.99 && Math.abs(x) <= 9.01);
});
