import assert from 'node:assert/strict';
import test from 'node:test';
import { roadnetPlan } from './roadnet.js';
import { terraLand } from './terraform.js';
import { trafficAvoid, trafficFlow, trafficIdm } from './traffic.js';

test('a driver speeds up when free and brakes hard when close', () => {
  assert.ok(trafficIdm(0) > 1.5);
  assert.ok(Math.abs(trafficIdm(16)) < 0.01);
  assert.ok(trafficIdm(15, 8, 0) < -4);
});

test('a car stops behind a standing obstacle without touching it', () => {
  let x = 0, v = 15;
  for (let i = 0; i < 1200; i += 1) { v = Math.max(0, v + trafficIdm(v, 100 - x, 0) / 60); x += v / 60; }
  assert.ok(v < 0.1 && x > 90 && x < 99);
});

test('cars stay on their roads and keep their distance', () => {
  const land = terraLand({ seed: 4, kind: 'hills', size: 600, detail: 129 });
  const net = roadnetPlan(land, { seed: 4, towns: 5 });
  const traffic = trafficFlow(net, { count: 16, seed: 2 });
  assert.ok(traffic.cars.length > 4);
  let moved = 0, touching = 0;
  for (let i = 0; i < 3600; i += 1) {
    traffic.step(1 / 30);
    for (const car of traffic.cars) {
      assert.ok(car.s >= -1e-6 && car.s <= net.roads[car.road].length + 1e-6);
      moved += car.speed / 30;
      if (i % 30 === 0) for (const other of traffic.cars) if (other.id > car.id && other.road === car.road && other.way === car.way && Math.abs(other.s - car.s) < 2) touching += 1;
    }
  }
  assert.ok(moved / traffic.cars.length > 300, `gridlock ${moved}`);
  assert.ok(touching < 4, `${touching}`);
  const p = traffic.pose(traffic.cars[0]);
  assert.ok([p.x, p.y, p.z, p.yaw, p.pitch, p.roll].every(Number.isFinite));
});

test('walkers heading at each other pass without overlapping', () => {
  const agents = [{ x: -5, z: 0, goalX: 5, goalZ: 0, vx: 0, vz: 0 }, { x: 5, z: 0, goalX: -5, goalZ: 0, vx: 0, vz: 0 }, { x: 0, z: -5, goalX: 0, goalZ: 5, vx: 0, vz: 0 }];
  let closest = Infinity;
  for (let i = 0; i < 900; i += 1) {
    trafficAvoid(agents, 1 / 30);
    for (let a = 0; a < 3; a += 1) for (let b = a + 1; b < 3; b += 1) closest = Math.min(closest, Math.hypot(agents[a]!.x - agents[b]!.x, agents[a]!.z - agents[b]!.z));
  }
  assert.ok(closest > 0.72, `${closest}`);
  for (const a of agents) assert.ok(Math.hypot(a.x - a.goalX, a.z - a.goalZ) < 0.3);
});
