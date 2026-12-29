import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePixels } from '../site/audit.js';
import { joints, skinWeights } from './rig.js';
import { heightOf, readSky } from './world.js';

test('shoulders sit at the edge of the body, and arm and leg corners follow their own bones', () => {
  const places = joints([-0.75, 0, -0.1], [0.75, 1.8, 0.1], 'T', 0.2) as Record<string, number[]>;
  assert.equal(places.leftArm[0], 0.2);
  assert.ok(places.leftHand[0] > places.leftForeArm[0] && places.leftHand[0] < 0.75);
  const names = Object.keys(places);
  const [hand, chest, foot] = skinWeights([[0.65, 1.44, 0], [0.18, 1.3, 0], [-0.1, 0.1, 0]], places, names, 'T') as Array<[number[], number[]]>;
  assert.match(names[hand[0][0]], /^left(ForeArm|Hand)$/);
  assert.doesNotMatch(names[chest[0][0]], /Arm|Hand/);
  assert.match(names[foot[0][0]], /^right/);
  for (const [, weights] of [hand, chest, foot]) assert.ok(Math.abs(weights[0] + weights[1] - 1) < 1e-9);
});

test('a changed picture is measured and boxed', () => {
  const before = new Uint8ClampedArray(400), after = before.slice();
  after[44] = 255;
  assert.deepEqual(comparePixels(before, after, 10), { share: 0.01, box: { x: 1, y: 1, w: 1, h: 1 } });
  assert.equal(comparePixels(before, before, 10).box, null);
});

test('a world is the same for the same seed, sinks into the sea at its rim and has land in it', () => {
  const height = heightOf('island', 4, 420), again = heightOf('island', 4, 420);
  assert.equal(height(31, -12), again(31, -12));
  for (const [x, z] of [[205, 0], [0, -205], [150, 150]]) assert.ok(height(x, z) < 0);
  let highest = -Infinity;
  for (let x = -100; x <= 100; x += 5) for (let z = -100; z <= 100; z += 5) highest = Math.max(highest, height(x, z));
  assert.ok(highest > 8);
  assert.ok(Math.abs(heightOf('desert', 2, 420)(209, 0) + 1) < 1e-9);
});

test('the sun is found where a sky picture is brightest', () => {
  const data = new Float32Array(16 * 8 * 4).fill(0.2);
  data.set([900, 900, 900], (1 * 16 + 8) * 4);
  const { sun, horizon } = readSky(data, 16, 8) as { sun: number[]; horizon: number[] };
  assert.ok(sun[1] > 0.5 && sun[0] > 0.3);
  assert.ok(Math.abs(Math.hypot(...sun) - 1) < 1e-9 && Math.abs(horizon[0] - 0.2) < 1e-6);
});
