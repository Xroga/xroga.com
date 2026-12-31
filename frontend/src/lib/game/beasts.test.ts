/* eslint-disable @typescript-eslint/no-explicit-any -- the plan and the bags are plain script values */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEAST_KINDS, beastDesign, defineBeast, beastKind, beastMass, beastMeshes, beastPlan, beastReach, beastSculpt, beastStride,
  dragonFlightCourse, dragonFlightLand, dragonFlightStep, dragonFlightThrough,
} from './beasts.js';

test('names people use find a kind', () => {
  assert.equal(beastKind('T-Rex'), 'dinosaur');
  assert.equal(beastKind('troll'), 'giant');
  assert.equal(beastKind(''), 'dragon');
  assert.throws(() => beastKind('nonsense'), /defineBeast/);
  for (const [name, kind] of [['stag', 'deer'], ['hawk', 'eagle'], ['puma', 'cat'], ['grizzly', 'bear'], ['pony', 'horse']]) assert.equal(beastKind(name), kind);
});

test('every kind has a sound skeleton with feet on the ground', () => {
  for (const kind of Object.keys(BEAST_KINDS)) {
    const plan = beastPlan(kind, 4);
    assert.ok(plan.joints.every((j: any, i: number) => j.parent < i), kind);
    assert.ok(plan.spec.fish ? plan.legs.length === 0 : plan.legs.length >= 2, kind);
    for (const leg of plan.legs) assert.ok(leg.joints[3][1] < 0.2, `${kind} foot height`);
  }
});

test('a limb reaches its target and keeps its bone lengths', () => {
  const { knee, end } = beastReach([0, 2, 0], [0, 0.5, 0.3], 1, 1, [0, 0, 1]);
  assert.ok(Math.abs(Math.hypot(knee[0]!, knee[1]! - 2, knee[2]!) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(end[0]! - knee[0]!, end[1]! - knee[1]!, end[2]! - knee[2]!) - 1) < 1e-6);
  assert.ok(knee[2]! > 0, 'the knee bends towards the pole');
  const far = beastReach([0, 0, 0], [0, -9, 0], 1, 1, [0, 0, 1]);
  assert.ok(far.end[1]! > -2);
});

test('a planted foot slides back evenly, then lifts and returns', () => {
  const a = beastStride(0.1, 0.6), b = beastStride(0.2, 0.6);
  assert.ok(a.planted && b.planted && a.lift === 0);
  assert.ok(Math.abs(a.z - b.z - 0.1 / 0.6) < 1e-9);
  assert.ok(beastStride(0.8, 0.6).lift > 0.9);
  assert.ok(Math.abs(beastStride(0.999999, 0.6).z - 0.5) < 1e-3);
});

test('sculpting a ball gives a closed surface facing outwards', () => {
  const s = beastSculpt([beastMass([0, 0, 0], [1, 1, 1], 0)], 0.1);
  const edges = new Map<string, number>();
  for (let i = 0; i < s.index.length; i += 3) for (let k = 0; k < 3; k += 1) {
    const a = s.index[i + k], b = s.index[i + ((k + 1) % 3)], key = a < b ? `${a}-${b}` : `${b}-${a}`;
    edges.set(key, (edges.get(key) || 0) + 1);
  }
  assert.ok([...edges.values()].every((n) => n === 2));
  for (let i = 0; i < s.position.length; i += 3) {
    assert.ok(Math.abs(Math.hypot(s.position[i], s.position[i + 1], s.position[i + 2]) - 1) < 0.03);
    assert.ok(s.position[i] * s.normal[i] + s.position[i + 1] * s.normal[i + 1] + s.position[i + 2] * s.normal[i + 2] > 0.9);
  }
});

test('a built creature has whole, finite, normalised skin', () => {
  const tone = [0.2, 0.1, 0.1];
  const tones = { body: tone, back: tone, belly: tone, membrane: tone, horn: tone, eye: tone, tooth: tone, mouth: tone, gum: tone };
  const made = beastMeshes('raptor', 2, tones, 0);
  for (const [name, bag] of Object.entries(made.parts) as [string, any][]) {
    const n = bag.position.length / 3;
    assert.equal(bag.skinWeight.length, n * 4, name);
    assert.ok(bag.position.every(Number.isFinite) && bag.normal.every(Number.isFinite) && bag.color.every(Number.isFinite), name);
    assert.ok(bag.index.every((i: number) => i < n), name);
    for (let v = 0; v < n; v += 1) assert.ok(Math.abs(bag.skinWeight[v * 4] + bag.skinWeight[v * 4 + 1] + bag.skinWeight[v * 4 + 2] + bag.skinWeight[v * 4 + 3] - 1) < 1e-5);
    assert.ok(bag.skinIndex.every((i: number) => i < made.plan.joints.length), name);
  }
});

test('sculpted bodies have no holes, even the thin small ones', () => {
  for (const kind of ['cat', 'horse', 'eagle', 'shark', 'fish']) {
    const plan = beastPlan(kind, 3), s = beastSculpt(plan.shapes, plan.spec.cell), edges = new Map<number, number>(), n = s.position.length / 3;
    for (let i = 0; i < s.index.length; i += 3) for (let k = 0; k < 3; k += 1) {
      const a = s.index[i + k], b = s.index[i + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b);
      edges.set(key, (edges.get(key) || 0) + 1);
    }
    assert.equal([...edges.values()].filter((count) => count < 2).length, 0, kind);
  }
});

test('the furred, feathered and swimming kinds build whole skin and their coats', () => {
  const tone = [0.2, 0.1, 0.1];
  const tones = { body: tone, back: tone, belly: tone, membrane: tone, horn: tone, eye: tone, tooth: tone, mouth: tone, gum: tone };
  for (const kind of ['wolf', 'horse', 'eagle', 'shark']) {
    const made = beastMeshes(kind, 2, tones, 0);
    for (const [name, bag] of Object.entries(made.parts) as [string, any][]) {
      const n = bag.position.length / 3;
      assert.equal(bag.skinWeight.length, n * 4, kind + name);
      assert.ok(bag.position.every(Number.isFinite) && bag.color.every(Number.isFinite), kind + name);
      assert.ok(bag.index.every((i: number) => i < n), kind + name);
      assert.ok(bag.skinIndex.every((i: number) => i < made.plan.joints.length), kind + name);
    }
    assert.equal(made.parts.shell.position.length > 0, kind === 'wolf', kind);
    assert.equal(made.parts.plume.position.length > 0, kind === 'eagle' || kind === 'horse', kind);
  }
});

test('diving gains speed, climbing spends it, flapping costs stamina', () => {
  const start = () => ({ x: 0, y: 150, z: 0, yaw: 0, pitch: 0, speed: 30, stamina: 1, health: 1 });
  const dive = start(), climb = start(), flap = start();
  for (let i = 0; i < 90; i += 1) { dragonFlightStep(dive, { dive: true }, 1 / 60); dragonFlightStep(climb, { pitch: 1 }, 1 / 60); dragonFlightStep(flap, { flap: true }, 1 / 60); }
  assert.ok(dive.speed > 38 && dive.y < 150);
  assert.ok(climb.speed < 27 && climb.y > 150);
  assert.ok(flap.speed > 45 && flap.stamina < 0.8);
});

test('the ground is never passed through and a hard strike hurts', () => {
  const s = { x: 0, y: 20, z: 0, yaw: 0, pitch: -1, speed: 60, stamina: 1, health: 1 };
  for (let i = 0; i < 120; i += 1) { dragonFlightStep(s, { dive: true }, 1 / 60, () => 0); assert.ok(s.y >= 3.19); }
  assert.ok(s.health < 1);
});

test('rings count only when flown through, and all of them clear the land', () => {
  const gate = { x: 0, y: 50, z: 0, yaw: 0, r: 10 };
  assert.ok(dragonFlightThrough({ x: 0, y: 50, z: -1 }, { x: 0, y: 50, z: 1 }, gate));
  assert.ok(!dragonFlightThrough({ x: 20, y: 50, z: -1 }, { x: 20, y: 50, z: 1 }, gate));
  assert.ok(!dragonFlightThrough({ x: 0, y: 50, z: 1 }, { x: 0, y: 50, z: 2 }, gate));
  const land = dragonFlightLand(3);
  for (const g of dragonFlightCourse(3, 12, land.floor)) assert.ok(g.y - land.floor(g.x, g.z) > 11);
});

test('a creature of any name is made from the nearest body', () => {
  const name = defineBeast('Elephant', { like: 'bear', proportions: { wide: 1.4, legs: 1.3, head: 1.3 }, colours: { body: '#8a8580' } });
  assert.equal(beastKind('elephant'), name);
  const made = beastPlan(name, 4), bear = beastPlan('bear', 4);
  assert.equal(made.kind, 'bear');
  assert.ok(made.points[made.chest].at[1] > bear.points[bear.chest].at[1]);
  for (const leg of made.legs) assert.ok(leg.joints[3][1] < 0.2);
  assert.ok(beastMeshes(name, 4, { body: [0.3, 0.3, 0.3], back: [0.1, 0.1, 0.1], belly: [0.5, 0.5, 0.5], membrane: [0.2, 0.1, 0.1], horn: [0.6, 0.5, 0.4], eye: [0.8, 0.5, 0.1], nose: [0, 0, 0], mouth: [0.2, 0, 0], tongue: [0.4, 0.1, 0.1], gum: [0.3, 0.1, 0.1], tooth: [0.8, 0.8, 0.7], claw: [0.1, 0.1, 0.1], mane: [0.1, 0.05, 0], head: [0.3, 0.3, 0.3], tail: [0.3, 0.3, 0.3], stripe: [0, 0, 0] }, 0).parts.hide);
  assert.throws(() => defineBeast('dragon', { like: 'wolf' }), /already a kind/);
});

test('a design gives one game its own creature and leaves the ready one as it was', () => {
  const ready = JSON.stringify(BEAST_KINDS.dragon);
  const design = { horns: 'ram', wings: false, spikes: 2, pupil: 'round', proportions: { neck: 1.4 } };
  const own = beastDesign('dragon', design);
  assert.equal(beastDesign('dragon'), 'dragon');
  assert.equal(beastDesign('dragon', { ...design }), own);
  assert.notEqual(beastDesign('dragon', { horns: 'crown' }), own);
  assert.equal(JSON.stringify(BEAST_KINDS.dragon), ready);
  const spec = BEAST_KINDS[own];
  assert.equal(spec.head.horns, 'ram');
  assert.equal(spec.head.pupil, 'round');
  assert.equal(spec.wings, undefined);
  assert.equal(spec.spikes.size, BEAST_KINDS.dragon.spikes.size * 2);
  assert.ok(beastPlan(own, 1).shapes.length > 0);
});
