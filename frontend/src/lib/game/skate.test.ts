/* eslint-disable @typescript-eslint/no-explicit-any -- stand-in courses and states of any shape */
import assert from 'node:assert/strict';
import test from 'node:test';
import { skateCentre, skateCombo, skateCourse, skateHalf, skateIk, skateNew, skatePose, skateStep } from './skate.js';

const flat = () => ({ long: 600, height: () => 0, things: [] as any[] });
const roll = (state: any, course: any, seconds: number, input: any = {}) => { const events: any[] = []; for (let t = 0; t < seconds; t += 1 / 90) events.push(...skateStep(state, input, 1 / 90, course)); return events; };
const ollie = (state: any, course: any) => { roll(state, course, 0.3, { jump: true }); return skateStep(state, {}, 1 / 90, course); };

test('the street is the same for a seed, goes downhill and keeps the road inside the corridor', () => {
  const a = skateCourse(3), b = skateCourse(3);
  assert.deepEqual(a.things, b.things);
  for (let s = 1; s < a.long; s += 5) { assert.ok(a.height(s + 5) < a.height(s)); assert.ok(Math.abs(skateCentre(s)) + skateHalf(s) < 11.5); }
  for (const kind of ['rail', 'ledge', 'ramp', 'cone', 'car', 'person']) assert.ok(a.things.some((t: any) => t.kind === kind), kind);
});

test('rolling downhill gathers speed, braking sheds it', () => {
  const state = skateNew(), course = skateCourse(3); course.things = [];
  state.s = 60; roll(state, course, 4);
  assert.ok(state.v > 7 && state.v < 24);
  const fast = state.v; roll(state, course, 1, { down: true });
  assert.ok(state.v < fast - 3);
});

test('an ollie with a kickflip lands, then banks points times the number of tricks', () => {
  const state = skateNew(), course = flat();
  ollie(state, course); assert.ok(state.air);
  skateStep(state, { flip: true }, 1 / 90, course);
  const events = roll(state, course, 1);
  assert.ok(events.some((e) => e.type === 'land'));
  assert.ok(events.some((e) => e.type === 'trick' && e.name === 'Kickflip'));
  roll(state, course, 2);
  assert.ok(state.score >= 300);
  assert.equal(state.combo.length, 0);
});

test('a flip started too late is a fall, and the run picks up again', () => {
  const state = skateNew(), course = flat();
  ollie(state, course); roll(state, course, 0.55);
  skateStep(state, { flip: true }, 1 / 90, course);
  assert.ok(roll(state, course, 0.6).some((e) => e.type === 'bail'));
  roll(state, course, 3);
  assert.equal(state.bail, 0); assert.equal(state.air, false);
});

test('coming down on a rail grinds it until balance is lost or it ends', () => {
  const state = skateNew(), course = flat();
  course.things = [{ kind: 'rail', s: 4, u: 0, long: 30 }];
  state.v = 8; ollie(state, course);
  assert.ok(roll(state, course, 0.8).some((e) => e.type === 'grind'));
  assert.ok(state.grind);
  const events = roll(state, course, 1.5, { right: true });
  assert.ok(events.some((e) => e.type === 'bail' && e.why === 'Lost balance'));
});

test('a parked car stops you and a cone only slows you', () => {
  const state = skateNew(), course = flat();
  course.things = [{ kind: 'cone', s: 5, u: 0, long: 1 }, { kind: 'car', s: 14, u: 0, long: 4.4 }];
  const events = roll(state, course, 5);
  assert.deepEqual(events.filter((e) => e.type === 'cone' || e.type === 'bail').map((e) => e.type), ['cone', 'bail']);
});

test('repeating a trick is worth less each time', () => {
  const state = skateNew(); state.combo = [{ name: 'a', points: 100 }, { name: 'a', points: 100 }, { name: 'b', points: 100 }];
  assert.deepEqual(skateCombo(state), { points: 270, times: 3 });
});

test('limbs keep their lengths in every stance', () => {
  const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const [joint, end] = skateIk([0, 1, 0], [0, 0.3, 0.2], 0.45, 0.43, [1, 0, 0]);
  assert.ok(Math.abs(far([0, 1, 0], joint) - 0.45) < 1e-6 && Math.abs(far(joint, end) - 0.43) < 1e-6);
  const stances: any[] = [{}, { crouch: 1 }, { pushing: true, push: 0.3 }, { air: true, airTime: 0.3, grab: 'Indy Grab' }, { grind: { lean: 0.5, name: 'Boardslide' } }, { air: true, airTime: 0.2, flip: { kind: 'kickflip', t: 0.2 } }, { bail: 1.4 }];
  for (const stance of stances) {
    const p = skatePose({ ...skateNew(), ...stance });
    for (const s of ['L', 'R']) {
      assert.ok(Math.abs(far(p[`hip${s}`], p[`knee${s}`]) - 0.45) < 1e-6, JSON.stringify(stance));
      assert.ok(Math.abs(far(p[`sh${s}`], p[`elbow${s}`]) - 0.3) < 1e-6, JSON.stringify(stance));
    }
  }
});
