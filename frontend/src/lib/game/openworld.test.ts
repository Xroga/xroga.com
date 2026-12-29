import assert from 'node:assert/strict';
import test from 'node:test';
import { urbanDrive, urbanFloor, urbanGrid, urbanLampSpots, urbanMission, urbanMissionStep, urbanPush, urbanReach, urbanRoute, urbanSignal, urbanStreetSolids, urbanStroll, urbanStroller, urbanTraffic, urbanWalk } from './openworld.js';
import { dice } from './play.js';

const grid = urbanGrid(5);
const still = { x: 0, y: 0, run: false, jump: false };
const walker = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, turn: 0, grounded: true });

test('a circle is pushed out of a wall, even from inside it, and stays in the city', () => {
  const wall = [{ x0: 0, z0: 0, x1: 10, z1: 10 }];
  assert.ok(Math.abs(urbanPush(-0.2, 5, 0.5, wall).x + 0.5) < 1e-9);
  assert.ok(Math.abs(urbanPush(9.8, 5, 0.5, wall).x - 10.5) < 1e-9);
  assert.equal(urbanPush(200, 0, 1, [], 100).x, 99);
});

test('walking forwards follows the camera, running is faster, a jump comes down', () => {
  const a = walker(), b = walker();
  for (let i = 0; i < 60; i += 1) { urbanWalk(a, { ...still, y: 1 }, Math.PI / 2, 1 / 60); urbanWalk(b, { ...still, y: 1, run: true }, Math.PI / 2, 1 / 60); }
  assert.ok(a.x > 1.2 && Math.abs(a.z) < 0.01 && b.x > a.x * 1.8);
  urbanWalk(a, { ...still, jump: true }, 0, 1 / 60);
  assert.equal(a.grounded, false);
  let top = 0;
  for (let i = 0; i < 90; i += 1) top = Math.max(top, urbanWalk(a, still, 0, 1 / 60).y);
  assert.ok(top > 0.6 && a.y === 0 && a.grounded);
});

test('a wall stops the walker but lets it slide along', () => {
  const a = walker(), wall = [{ x0: -20, z0: 2, x1: 20, z1: 4 }];
  for (let i = 0; i < 240; i += 1) urbanWalk(a, { ...still, x: -0.6, y: 1 }, 0, 1 / 60, wall);
  assert.ok(a.z <= 2 - 0.33 && a.x > 3);
});

test('pavements are raised and roads are not; lamp posts stand on pavements', () => {
  assert.equal(urbanFloor(grid.lane(2), grid.lane(2) + 20, grid.half), 0);
  assert.equal(urbanFloor(grid.lane(2) + 10, grid.lane(2) + 20, grid.half), 0.22);
  for (const [x, z] of urbanLampSpots(5)) assert.ok(Math.abs(x) < grid.half + 2 && Math.abs(z) < grid.half + 2);
  assert.ok(urbanStreetSolids(5).length > urbanLampSpots(5).length);
});

test('the camera comes in front of a building', () => {
  const box = [{ x0: -5, z0: -6, x1: 5, z1: -4 }];
  assert.equal(urbanReach({ x: 0, z: 0 }, { x: 0, z: 8 }, box), 1);
  assert.ok(Math.abs(urbanReach({ x: 0, z: 0 }, { x: 0, z: -8 }, box, 0) - 0.5) < 1e-9);
});

test('a car speeds up, steers right with positive steer, brakes and rolls to rest', () => {
  const car = { x: 0, z: 0, heading: 0, speed: 0, steer: 0, slide: 0 };
  for (let i = 0; i < 120; i += 1) urbanDrive(car, { throttle: 1, steer: 0 }, 1 / 60);
  assert.ok(car.speed > 15 && car.z > 10 && car.x === 0);
  for (let i = 0; i < 60; i += 1) urbanDrive(car, { throttle: 0.5, steer: 1 }, 1 / 60);
  assert.ok(car.heading < -0.3);
  for (let i = 0; i < 600; i += 1) urbanDrive(car, { throttle: 0, steer: 0, brake: true }, 1 / 60);
  assert.ok(Math.abs(car.speed) < 0.2);
});

test('traffic keeps to the right, stays on the map and waits at red', () => {
  const random = dice(4).next;
  const car = urbanRoute(grid, random, { from: [0, 0], to: [1, 0], along: 5 });
  assert.ok(Math.abs(car.z - (grid.lane(0) + 2.4)) < 1e-6, 'heading +x the right hand side is +z');
  // A moment when the street along x shows red at the next crossing.
  let when = 0;
  while (urbanSignal(when, 1, 0).axis !== 'z') when += 1;
  for (let i = 0; i < 480; i += 1) urbanTraffic(grid, car, 1 / 60, when, [], random);
  assert.ok(car.going < 0.3 && car.x < grid.lane(1) - 7);
  for (let i = 0; i < 6000; i += 1) {
    urbanTraffic(grid, car, 1 / 30, i / 30, [], random);
    assert.ok(Math.abs(car.x) < grid.half && Math.abs(car.z) < grid.half);
  }
});

test('traffic stops behind what is in its way', () => {
  const car = urbanRoute(grid, dice(2).next, { from: [0, 0], to: [1, 0], along: 2 });
  const block = [{ x: car.x + 12, z: car.z }];
  for (let i = 0; i < 300; i += 1) urbanTraffic(grid, car, 1 / 60, 0, block);
  assert.ok(car.going < 0.2 && car.x < block[0]!.x - 3);
});

test('a walker runs out of the way of a car and then walks back to the pavement', () => {
  const w = urbanStroller(grid, dice(9).next, 2, 2), from = { x: w.x, z: w.z };
  for (let i = 0; i < 20; i += 1) urbanStroll(w, 1 / 30, [{ x: w.x - 6, z: w.z, vx: 12, vz: 0 }]);
  assert.ok(Math.abs(w.z - from.z) > 0.8 && w.speed > 3);
  for (let i = 0; i < 300; i += 1) urbanStroll(w, 1 / 30);
  assert.ok(w.scared <= 0 && w.speed < 2);
});

test('collect, deliver and chase can each be passed, and time runs out', () => {
  const random = dice(5).next, from = { x: 0, z: 0 };
  const collect = urbanMission('collect', grid, random, from);
  for (const g of collect.goals) urbanMissionStep(collect, 0.1, { x: g.x, z: g.z });
  assert.ok(collect.done);
  const deliver = urbanMission({ type: 'deliver', reward: 90, time: 5 }, grid, random, from);
  assert.equal(urbanMissionStep(deliver, 100, { x: 999, z: 999 }), null, 'the clock starts at pick up');
  assert.equal(urbanMissionStep(deliver, 0.1, deliver.goals[0]), 'part');
  assert.equal(urbanMissionStep(deliver, 0.1, deliver.goals[1]), 'done');
  assert.equal(deliver.reward, 90);
  const chase = urbanMission('chase', grid, random, from);
  assert.equal(urbanMissionStep(chase, 0.1, { x: 0, z: 0, target: { x: 30, z: 0 }, rammed: 0.34 }), null);
  let out = null;
  for (let i = 0; i < 100 && !out; i += 1) out = urbanMissionStep(chase, 0.1, { x: 0, z: 0, target: { x: 6, z: 0 } });
  assert.equal(out, 'done');
  const late = urbanMission('collect', grid, random, from);
  assert.equal(urbanMissionStep(late, 999, { x: 999, z: 999 }), 'failed');
});
