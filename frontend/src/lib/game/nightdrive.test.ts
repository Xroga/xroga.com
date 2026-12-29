import assert from 'node:assert/strict';
import test from 'node:test';
import { nightCar, nightCourse, nightCut, nightLand, nightProgress, nightRival, nightSpot, nightStep } from './nightdrive.js';

test('each seed makes its own closed road that climbs, banks and never meets itself', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const course = nightCourse(seed);
    const { samples } = course;
    let low = 0, high = 0, banked = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const p = samples[i], q = samples[(i + 1) % samples.length];
      assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 6 && Math.abs(q.y - p.y) < 0.6, `seed ${seed}: a gap in the road`);
      low = Math.min(low, p.y); high = Math.max(high, p.y); banked = Math.max(banked, Math.abs(p.bank));
      for (let j = i + 60; j < samples.length - (i < 60 ? 60 - i : 0); j += 6) assert.ok(Math.hypot(samples[j].x - p.x, samples[j].z - p.z) > 26, `seed ${seed}: the road meets itself`);
    }
    assert.ok(high - low > 8 && banked > 0.02);
  }
});

test('a distance along the road wraps and left is left', () => {
  const course = nightCourse(4);
  const a = nightSpot(course, 100, 0, {}), b = nightSpot(course, 100 + course.length, 0, {}), left = nightSpot(course, 100, 3, {});
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01);
  // Left of a heading is the direction it turns to when the angle grows.
  assert.ok((left.x - a.x) * Math.cos(a.heading) - (left.z - a.z) * Math.sin(a.heading) > 2.9);
});

test('the car accelerates, brakes, steers right and is held by the rails', () => {
  const course = nightCourse(4);
  const car = nightCar({ s: 10 });
  for (let i = 0; i < 180; i += 1) nightStep(car, { throttle: 1 }, course);
  assert.ok(car.v > 30);
  const fast = car.v;
  for (let i = 0; i < 60; i += 1) nightStep(car, { throttle: -1 }, course);
  assert.ok(car.v < fast - 20);
  const turning = nightCar({ s: 10, v: 20 });
  for (let i = 0; i < 30; i += 1) nightStep(turning, { steer: 1 }, course);
  assert.ok(turning.u < -0.5);
  for (let i = 0; i < 900; i += 1) { nightStep(turning, { steer: 1, throttle: 1 }, course); assert.ok(Math.abs(turning.u) <= 6.11 && Number.isFinite(turning.s)); }
});

test('rivals lap the circuit cleanly', () => {
  for (const seed of [1, 4, 9]) {
    const course = nightCourse(seed), car = nightCar({ s: 5, top: 68, power: 15.5 });
    let hits = 0, time = 0;
    while (car.lap < 1 && time < 120) { nightStep(car, nightRival(car, course, [car]), course, 1 / 60); time += 1 / 60; if (car.hit > 3) hits += 1; }
    assert.equal(car.lap, 1, `seed ${seed}: no lap`);
    assert.ok(time < 70 && hits < 4, `seed ${seed}: ${time.toFixed(1)} s, ${hits} hits`);
    assert.ok(nightProgress(car, course) >= course.length);
  }
});

test('the land lies under the road and rock stands beside it', () => {
  const course = nightCourse(4), land = nightLand(course);
  let cuts = 0;
  for (let i = 0; i < course.count; i += 11) {
    for (const u of [-5, 0, 5]) {
      const at = nightSpot(course, course.samples[i].s, u, {});
      assert.ok(land.height(at.x, at.z) < at.y - 0.05, 'ground through the road');
    }
    if (nightCut(course, i).high > 5) cuts += 1;
  }
  assert.ok(cuts > 5);
});
