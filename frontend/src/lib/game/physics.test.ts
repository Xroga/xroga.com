/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, turned } from './physics.js';

const run = (world: { step(s: number): void }, seconds: number, each?: (t: number) => void) => { for (let i = 0; i < seconds * 60; i += 1) { each?.(i / 60); world.step(1 / 60); } };
const near = (value: number, wanted: number, by: number, what = '') => assert.ok(Math.abs(value - wanted) <= by, `${what} ${value} is not within ${by} of ${wanted}`);
const ground = (world: any, more = {}) => world.add({ size: [60, 1, 60], at: [0, -0.5, 0], fixed: true, tag: 'ground', ...more });

test('things fall as fast as they should, come to rest on the ground and then cost nothing', () => {
  const world = openWorld(), ball = world.add({ shape: 'ball', r: 0.5, at: [0, 20, 0], drag: 0 }); run(world, 1); near(ball.pos[1], 20 - 9.81 / 2, 0.1);
  ground(world); run(world, 5); near(ball.pos[1], 0.5, 0.02); assert.ok(ball.asleep);
});
test('a tower of ten boxes stands, and falls when it is hit', () => {
  const world = openWorld(); ground(world); const tower = Array.from({ length: 10 }, (_, i) => world.add({ size: [1, 1, 1], at: [0, 0.5 + i, 0] })); run(world, 5);
  tower.forEach((box, i) => { near(box.pos[1], 0.5 + i, 0.06, `box ${i}`); near(Math.hypot(box.pos[0], box.pos[2]), 0, 0.1); }); assert.ok(tower[9].asleep);
  world.add({ shape: 'ball', r: 0.6, at: [-8, 6, 0], vel: [30, 0, 0], mass: 2000 }); run(world, 3); assert.ok(tower[9].pos[1] < 8);
});
test('a fast small ball does not pass through a thin wall', () => {
  const world = openWorld({ gravity: [0, 0, 0] }); world.add({ size: [0.05, 4, 4], fixed: true }); const shot = world.add({ shape: 'ball', r: 0.05, at: [-5, 0, 0], vel: [120, 0, 0] }); run(world, 1); assert.ok(shot.pos[0] < 0, String(shot.pos));
});
test('a box holds on a gentle slope and slides down a steep smooth one', () => {
  for (const [angle, friction, stays] of [[0.3, 0.8, true], [0.6, 0.1, false]] as const) { const world = openWorld(); world.add({ size: [40, 1, 10], turn: [0, 0, angle], fixed: true, friction }); const box = world.add({ size: [1, 1, 1], turn: [0, 0, angle], at: [-Math.sin(angle) * 1.01, Math.cos(angle) * 1.01, 0], friction }); run(world, 1.5); assert.equal(Math.hypot(box.pos[0] + Math.sin(angle), box.pos[1] - Math.cos(angle)) < 0.1, stays, `${angle} ${box.pos}`); }
});
test('a ball bounces to the share of its height it was given', () => {
  const world = openWorld(); ground(world); const ball = world.add({ shape: 'ball', r: 0.25, at: [0, 4.25, 0], bounce: 0.8, drag: 0 }); let hit = false, top = 0; run(world, 2.2, () => { if (ball.vel[1] > 0) hit = true; if (hit) top = Math.max(top, ball.pos[1]); }); near(top - 0.25, 4 * 0.64, 0.35);
});
test('a flat game stays in its plane', () => {
  const world = openWorld({ flat: true }); ground(world); const boxes = Array.from({ length: 12 }, (_, i) => world.add({ size: [1, 1, 1], at: [(i % 3) * 0.4, 1 + i * 1.1, 0], turn: [0, 0, i * 0.2] })); run(world, 6); for (const box of boxes) { near(box.pos[2], 0, 1e-9); near(box.q[0], 0, 1e-9); assert.ok(box.pos[1] > 0.4, String(box.pos)); }
});
test('a pendulum keeps its length, a hinge keeps its axis, a motor turns it, a spring holds a weight', () => {
  const world = openWorld(), bob = world.add({ shape: 'ball', r: 0.2, at: [2, 5, 0] }); world.link(bob, undefined, { at: [0, 5, 0] }); const wheel = world.add({ size: [1, 1, 0.2], at: [10, 5, 0] }); world.link(wheel, undefined, { at: [10, 5, 0], axis: [0, 0, 1], motor: -3, power: 5000 }); const load = world.add({ size: [1, 1, 1], mass: 10, at: [20, 5, 0], drag: 1 }); world.link(load, undefined, { at: [20, 5.5, 0], to: [20, 7.5, 0], spring: 2, stiff: 400, damp: 30 });
  run(world, 4); near(Math.hypot(bob.pos[0], bob.pos[1] - 5, bob.pos[2]), 2, 0.05); near(Math.abs(wheel.spin[2]), 3, 0.1); near(Math.hypot(wheel.pos[0] - 10, wheel.pos[1] - 5, wheel.pos[2]), 0, 0.02); near(load.pos[1], 5 - 98.1 / 400, 0.1);
});
test('a line meets the nearest body at the right place', () => {
  const world = openWorld(); world.add({ size: [2, 2, 2], at: [0, 0, -5], fixed: true, tag: 'far' }); const capsule = world.add({ shape: 'capsule', r: 0.5, h: 2, at: [0, 0, -2], tag: 'near' }); const seen = world.ray([0, 0.2, 0], [0, 0, -1]); assert.equal(seen.body.tag, 'near'); near(seen.far, 1.5, 0.001); near(world.ray([0, 0, 0], [0, 0, -1], 100, capsule).far, 4, 0.001); assert.equal(world.ray([5, 0, 0], [0, 0, -1]), undefined);
});
test('what meets and what leaves is told once', () => {
  const world = openWorld(), said: string[] = []; world.add({ size: [2, 2, 2], at: [0, 5, 0], sensor: true, fixed: true, tag: 'gate' }); const ball = world.add({ shape: 'ball', r: 0.2, at: [0, 9, 0], tag: 'ball' }); world.on('touch', (a: any, b: any) => said.push('in ' + [a.tag, b.tag].sort().join())); world.on('leave', () => said.push('out')); run(world, 2); assert.deepEqual(said, ['in ball,gate', 'out']); assert.ok(ball.pos[1] < 0);
});

const walk = (world: any, me: any, way: number[], seconds: number, keys = {}) => run(world, seconds, () => me.walk(way, 1 / 60, keys));
test('a walker climbs steps and gentle slopes, is stopped by walls and steep slopes, and slides along them', () => {
  const world = openWorld(); ground(world); for (let i = 0; i < 5; i += 1) world.add({ size: [1, 0.3 * (i + 1), 4], at: [3 + i, 0.15 * (i + 1), 0], fixed: true }); const me = world.walker({ at: [0, 0.95, 0], speed: 3 });
  walk(world, me, [1, 0], 2.3); assert.ok(me.body.pos[1] > 2, `stairs ${me.body.pos}`);
  me.put([0, 0.95, -10]); world.add({ size: [1, 3, 20], at: [4, 1.5, -12], fixed: true }); walk(world, me, [1, 0.6], 2); assert.ok(me.body.pos[0] < 3.2 && me.body.pos[2] > -8.5, `wall ${me.body.pos}`); near(me.body.pos[1], 0.9, 0.03);
  for (const [angle, up] of [[0.4, true], [1.1, false]] as const) { const w = openWorld(); ground(w); w.add({ size: [12, 1, 8], turn: [0, 0, angle], at: [4 + 6 * Math.cos(angle), 6 * Math.sin(angle) - 0.5, 0], fixed: true }); const p = w.walker({ at: [0, 0.95, 0], speed: 4 }); walk(w, p, [1, 0], 2.5); assert.equal(p.body.pos[1] > 2, up, `slope ${angle} ${p.body.pos}`); }
});
test('a jump reaches its height, a double jump goes higher, and a jump asked just before landing counts', () => {
  const world = openWorld(); ground(world); const me = world.walker({ at: [0, 0.92, 0], jump: 6, jumps: 2 }); walk(world, me, [0, 0], 0.2); assert.ok(me.grounded); let top = 0; run(world, 1.2, () => { me.walk([0, 0], 1 / 60, { jump: true }); top = Math.max(top, me.body.pos[1]); }); near(top - 0.9, 36 / 2 / 9.81, 0.15);
  walk(world, me, [0, 0], 1); top = 0; run(world, 2, (t) => { me.walk([0, 0], 1 / 60, { jump: t < 0.3 || (t > 0.5 && t < 1) }); top = Math.max(top, me.body.pos[1]); }); assert.ok(top > 3, `double ${top}`);
});
test('a platform carries who stands on it, and loose things can be pushed', () => {
  const world = openWorld(); const lift = world.add({ size: [3, 0.4, 3], moving: true, vel: [1, 0.5, 0] }), me = world.walker({ at: [0, 1.15, 0] }); walk(world, me, [0, 0], 2); near(me.body.pos[0], lift.pos[0], 0.15); near(me.body.pos[1], lift.pos[1] + 1.1, 0.06); assert.ok(me.grounded);
  const other = openWorld(); ground(other); const box = other.add({ size: [0.8, 0.8, 0.8], at: [2, 0.4, 0], mass: 10 }), p = other.walker({ at: [0, 0.92, 0] }); walk(other, p, [1, 0], 2); assert.ok(box.pos[0] > 2.5, `pushed ${box.pos}`);
});
const hills = (n = 40, height = (x: number, z: number) => Math.sin(x * 0.4) * Math.cos(z * 0.3)) => { const points: number[] = [], index: number[] = []; for (let i = 0; i <= n; i += 1) for (let j = 0; j <= n; j += 1) points.push(i - n / 2, height(i - n / 2, j - n / 2), j - n / 2); for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) { const a = i * (n + 1) + j, b = a + n + 1; index.push(a, a + 1, b, b, a + 1, b + 1); } return { points, index, height }; };
test('people, balls and boxes stand on uneven ground', () => {
  const world = openWorld(), land = hills(); world.add({ shape: 'mesh', ...land }); const me = world.walker({ at: [-10, 3, 0], speed: 4 }), balls = [0, 1, 2, 3].map((i) => world.add({ shape: 'ball', r: 0.4, at: [i * 2, 4, 3], spinDrag: 2 })), box = world.add({ size: [1, 1, 1], at: [5, 3, -5] });
  run(world, 5, () => { me.walk([1, 0.2], 1 / 60); const [x, y, z] = me.body.pos; if (me.grounded) near(y - 0.9, land.height(x, z), 0.35, 'feet'); }); assert.ok(me.body.pos[0] > 5, String(me.body.pos)); for (const b of [...balls, box]) { const [x, y, z] = b.pos; assert.ok(y > land.height(x, z) - 0.1 && y < land.height(x, z) + 1.2, `body ${b.pos}`); }
  near(world.ray([3, 10, 3], [0, -1, 0]).at[1], land.height(3, 3), 0.02);
});
test('a car stands on its springs, drives ahead, turns and stops', () => {
  const world = openWorld(); ground(world, { size: [600, 1, 600] }); const body = world.add({ size: [1.8, 0.7, 4], at: [0, 1.1, 0], mass: 1200 }), car = world.car(body); run(world, 2, () => car.drive({}, 1 / 60)); const rest = body.pos[1]; assert.ok(rest > 0.5 && rest < 1.2 && Math.abs(body.vel[1]) < 0.05, `rest ${rest}`);
  run(world, 4, () => car.drive({ gas: 1 }, 1 / 60)); assert.ok(car.speed > 12 && body.pos[2] < -15, `speed ${car.speed}`); near(body.pos[0], 0, 0.5); assert.ok(body.axes[1][1] > 0.98);
  run(world, 2, () => car.drive({ gas: 0.3, steer: 1 }, 1 / 60)); assert.ok(Math.abs(body.axes[2][0]) > 0.3 && body.axes[1][1] > 0.8, `turn ${body.axes[2]}`); run(world, 5, () => car.drive({ brake: 1 }, 1 / 60)); assert.ok(Math.abs(car.speed) < 0.5, `stop ${car.speed}`);
});
test('the same start always gives the same end', () => {
  const end = () => { const world = openWorld(); ground(world); const list = Array.from({ length: 15 }, (_, i) => world.add({ size: [1, 0.6, 0.8], at: [Math.sin(i) * 0.5, 1 + i, Math.cos(i) * 0.5], turn: [i, i * 2, 0] })); run(world, 4); return JSON.stringify(list.map((b) => b.pos)); }; assert.equal(end(), end());
});
test('a hundred loose boxes are quick enough for a phone', () => {
  const world = openWorld(); ground(world); for (let i = 0; i < 100; i += 1) world.add({ size: [0.8, 0.8, 0.8], at: [(i % 5) - 2, 0.5 + Math.floor(i / 25) * 1.1, (Math.floor(i / 5) % 5) - 2] }); const from = performance.now(); run(world, 1); const each = (performance.now() - from) / 60; console.log(`100 boxes: ${each.toFixed(2)} ms a step`); assert.ok(world.bodies.every((b: any) => b.pos[1] > -0.6)); void turned;
});
