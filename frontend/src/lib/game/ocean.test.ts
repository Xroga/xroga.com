import assert from 'node:assert/strict';
import test from 'node:test';
import { oceanBoatStep, oceanCollect, oceanCourse, oceanElbow, oceanFlyStep, oceanHeight, oceanIslands, oceanLines, oceanSurface, oceanWaves } from './ocean.js';

test('the surface is where the drawn Gerstner points are', () => {
  const waves = oceanWaves(3), t = 7.3;
  // Push a flat point out as the shader does, then ask for the height at the place it arrived.
  for (const [px, pz] of [[0, 0], [12.5, -40], [-133, 77]]) {
    let x = px, z = pz, y = 0;
    for (const v of waves) { const a = v.k * (v.dx * px + v.dz * pz) - v.w * t + v.phase; x += v.dx * Math.cos(a) * v.q * v.a; z += v.dz * Math.cos(a) * v.q * v.a; y += Math.sin(a) * v.a; }
    assert.ok(Math.abs(oceanSurface(waves, x, z, t).y - y) < 0.05);
  }
  assert.ok(waves.reduce((s, v) => s + v.q * v.k * v.a, 0) < 1, 'crests never fold over');
});

test('islands stand out of a deep sea, and the start is open water', () => {
  for (const seed of [1, 3, 8]) {
    const islands = oceanIslands(seed);
    assert.equal(islands.length, 7);
    for (const one of islands) assert.ok(oceanHeight(islands, one.x, one.z) > 12);
    assert.equal(oceanHeight(islands, 3000, 3000), -16);
    for (let z = -10; z <= 110; z += 10) assert.ok(oceanHeight(islands, 0, z) < -1, `seed ${seed} shoal at ${z}`);
  }
});

test('the boat gathers way, turns right with a positive turn, and stops at a beach', () => {
  const boat = { x: 0, z: 0, heading: 0, speed: 0, lean: 0 };
  for (let i = 0; i < 300; i += 1) oceanBoatStep(boat, { forward: 1 }, 1 / 60);
  assert.ok(boat.speed > 14 && boat.speed <= 23 && boat.z > 30);
  oceanBoatStep(boat, { forward: 1, turn: 1 }, 0.1);
  assert.ok(boat.heading < 0);
  const shore = { x: 0, z: 0, heading: 0, speed: 0, lean: 0 };
  for (let i = 0; i < 600; i += 1) oceanBoatStep(shore, { forward: 1 }, 1 / 60, (_x, z) => (z > 20 ? 2 : -10));
  assert.ok(shore.z < 20);
});

test('the bird climbs, dives no lower than the floor and no higher than the ceiling', () => {
  const bird = { x: 0, y: 20, z: 0, heading: 0, speed: 20, climb: 0, bank: 0 };
  for (let i = 0; i < 120; i += 1) oceanFlyStep(bird, { up: 1 }, 1 / 60);
  assert.ok(bird.y > 35);
  for (let i = 0; i < 600; i += 1) oceanFlyStep(bird, { up: -1 }, 1 / 60, () => 5);
  assert.ok(bird.y >= 4.5 && bird.y < 6);
  for (let i = 0; i < 2000; i += 1) oceanFlyStep(bird, { up: 1 }, 1 / 60);
  assert.ok(bird.y <= 190);
});

test('rings are as many as asked and each is taken once', () => {
  const rings = oceanCourse(oceanIslands(2), [{ x: 8, z: 150, heading: 0 }], 16);
  assert.equal(rings.length, 16);
  assert.equal(oceanCollect(rings, rings[0]), 1);
  assert.equal(oceanCollect(rings, rings[0]), 0);
  assert.equal(oceanCollect(rings, { x: 900, y: 2, z: 900 }), 0);
});

test('the hull is a boat shape: chine inside the sheer, keel lowest, a pointed stem', () => {
  for (let i = 0; i <= 100; i += 1) {
    const l = oceanLines(i / 100);
    assert.ok(l.keel <= l.step + 1e-9 && l.step <= l.top + 1e-9, `heights at ${i}`);
    assert.ok(l.chine <= l.sheer + 1e-9 && l.sheer >= 0, `widths at ${i}`);
  }
  assert.ok(oceanLines(0).keel < -0.3 && oceanLines(0).sheer > 0.9, 'a deep, wide transom');
  const stem = oceanLines(1);
  assert.ok(stem.sheer < 1e-6 && Math.abs(stem.keel - stem.top) < 0.02, 'the lines meet at the stem');
});

test('a bent limb keeps the lengths of its bones and bends toward the pole', () => {
  const root = [0, 1, 0], goal = [0, 0.6, 0.5], mid = oceanElbow(root, goal, 0.45, 0.42, [0, 2, 1]);
  assert.ok(Math.abs(Math.hypot(...mid.map((v, k) => v - root[k])) - 0.45) < 1e-6);
  assert.ok(Math.abs(Math.hypot(...mid.map((v, k) => v - goal[k])) - 0.42) < 1e-6);
  assert.ok(mid[1] > 0.8, 'the knee is up');
  // Too far to reach: the limb is held straight rather than broken.
  assert.ok(oceanElbow([0, 0, 0], [0, 0, 9], 1, 1, [0, 1, 0]).every((v) => Number.isFinite(v)));
});
