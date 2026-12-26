import assert from 'node:assert/strict';
import test from 'node:test';
import { roadLoop } from './road3d.js';
import { landShape, within } from './terrain.js';

const points = roadLoop(7, 1800) as number[][];

test('a stretch of the loop may wrap past its start', () => {
  assert.equal(within(0.99, 0.9, 0.2), 1);
  assert.equal(within(0.5, 0.9, 0.2), 0);
});

test('the flat road stays flat', () => {
  const land = landShape(points, { seed: 7 });
  assert.equal(land.flat, true);
  assert.equal(land.water, null);
  assert.ok(land.lift.every((v: number) => Math.abs(v) === 0));
  assert.ok(Math.abs(land.deck(...(points[10] as [number, number]))) < 1e-9);
});

test('a climbing road is driveable, and water never covers it', () => {
  const land = landShape(points, { seed: 7, climb: 18, lake: true, bridge: true, cliffs: true });
  const n = points.length;
  assert.ok(Math.max(...land.lift) - Math.min(...land.lift) > 10);
  for (let i = 0; i < n; i += 1) {
    const [x, z] = points[i]!, [fx, fz] = points[(i + 1) % n]!;
    assert.ok(Math.abs(land.lift[(i + 1) % n] - land.lift[i]) / Math.hypot(fx! - x!, fz! - z!) < 0.14, `too steep at ${i}`);
    assert.ok(Math.abs(land.deck(x, z) - land.lift[i]) < 0.05);
    assert.ok(land.deck(x, z) > land.water + 4);
    assert.ok(land.ground(x, z) < land.lift[i], 'the land shows through the road');
  }
  // The lake reaches far out from the road, with no wall of land behind it.
  const [lx, lz] = points[Math.round(n * 0.4)]!, far = 1 + 150 / Math.hypot(lx!, lz!);
  assert.ok(land.ground(lx! * far, lz! * far) < land.water);
  // Under the middle of the bridge there is water, and the deck is still there.
  const middle = points[Math.round(n * 0.25)]!;
  assert.ok(land.ground(middle[0], middle[1]) < land.water);
});
