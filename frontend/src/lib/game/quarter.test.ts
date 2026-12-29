/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { quarterFloor, quarterGovernor, quarterPlan, quarterPush, quarterThin } from './quarter.js';

const STYLES = ['boulevard', 'oldtown', 'brick'];

test('the same seed lays the same district, another seed another', () => {
  assert.deepEqual(quarterPlan({ seed: 4 }), quarterPlan({ seed: 4 }));
  assert.notDeepEqual(quarterPlan({ seed: 4 }).lots, quarterPlan({ seed: 5 }).lots);
  assert.equal(quarterPlan({ style: 'paris' }).style, 'boulevard');
  assert.equal(quarterPlan({ style: 'nowhere' }).style, 'boulevard');
});

test('houses have storeys, fit their street front and never stand in a road', () => {
  for (const style of STYLES) for (let seed = 1; seed <= 8; seed += 1) {
    const plan = quarterPlan({ seed, style });
    assert.ok(plan.lots.length > 80, 'a district, not a street');
    for (const lot of plan.lots) {
      assert.ok(lot.floors >= 2 && lot.floors <= 5);
      assert.ok(lot.width > 4 && lot.width < 14, `width ${lot.width}`);
      // The middle of the front, one metre out, is pavement or road; one metre in is not a road.
      const x = lot.ox + Math.cos(lot.yaw) * lot.width / 2 - Math.sin(lot.yaw), z = lot.oz - Math.sin(lot.yaw) * lot.width / 2 - Math.cos(lot.yaw);
      if (Math.abs(x) < plan.half.x && Math.abs(z) < plan.half.z) assert.ok(plan.solids.some((s: any) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1), 'inside its block');
    }
  }
});

test('the spawn is free and every street can be walked from end to end', () => {
  for (const style of STYLES) for (const blocks of [2, 3, 4]) for (let seed = 1; seed <= 5; seed += 1) {
    const plan = quarterPlan({ seed, style, blocks });
    assert.equal(quarterPush(plan, [], { x: plan.spawn.x, z: plan.spawn.z }, 0.5), false);
    for (const s of plan.streets) for (let t = 0.02; t < 0.99; t += 0.02) {
      const at = { x: s.from.x + (s.to.x - s.from.x) * t, z: s.from.z + (s.to.z - s.from.z) * t };
      assert.equal(quarterPush(plan, [], at, 1), false, `street blocked at ${at.x},${at.z}`);
      assert.equal(quarterFloor(plan, at.x, at.z), 0);
    }
  }
});

test('walls and posts push back, and pavements stand a kerb high', () => {
  const plan = quarterPlan({ seed: 2 }), block = plan.solids[0];
  const inside = { x: block.x0 + 0.1, z: (block.z0 + block.z1) / 2 };
  assert.equal(quarterPush(plan, [], inside, 0.4), true);
  assert.ok(Math.abs(inside.x - (block.x0 - 0.4)) < 1e-9);
  const far = { x: 999, z: -999 };
  quarterPush(plan, [], far, 1);
  assert.deepEqual(far, { x: plan.half.x - 1, z: -plan.half.z + 1 });
  const onPost = { x: plan.spawn.x, z: plan.spawn.z };
  assert.equal(quarterPush(plan, [{ x: onPost.x, z: onPost.z, r: 0.3 }], onPost, 0.4), true);
  assert.ok(Math.hypot(onPost.x - plan.spawn.x, onPost.z - plan.spawn.z) >= 0.69);
  assert.equal(quarterFloor(plan, block.x0 - 0.5, (block.z0 + block.z1) / 2), 0.14);
});

test('no top-level name here is used by another game part, since they are bundled into one', () => {
  const here = new URL('./', import.meta.url);
  const names = (file: string) => [...readFileSync(new URL(file, here), 'utf8').matchAll(/^(?:async )?(?:function|const|let|class) ([A-Za-z0-9_]+)/gm)].map((m) => m[1]!);
  const mine = new Set(names('quarter.js'));
  for (const file of readdirSync(here).filter((f) => f.endsWith('.js') && f !== 'quarter.js')) for (const name of names(file)) assert.ok(!mine.has(name), `${name} is also in ${file}`);
  const source = readFileSync(new URL('quarter.js', here), 'utf8');
  assert.match(source, /^export \{ cityQuarter \};$/m);
  assert.doesNotMatch(source, /\b(fetch|localStorage)\b|https?:\/\//);
});

test('slow frames lower the detail, one step at a time, and it comes back at most once', () => {
  const governor = quarterGovernor();
  const run = (gap: number, level: number, frames: number) => { const said: number[] = []; for (let i = 0; i < frames; i += 1) { const s = governor.frame(gap, level); if (s) said.push(s); } return said; };
  assert.deepEqual(run(40, 0, 100), [1]);
  assert.deepEqual(run(40, 2, 300), [], 'nothing below the lowest');
  assert.deepEqual(run(900, 0, 300), [], 'a hidden tab is not a slow machine');
  governor.rest();
  assert.deepEqual(run(16, 1, 2000), [-1]);
});

test('thinning a shape keeps its size and drops what collapses', () => {
  const p: number[] = [];
  for (let i = 0; i < 100; i += 1) p.push(i * 0.01, 0, 0, i * 0.01 + 0.01, 0, 0, i * 0.01, 0.01, 0);
  p.push(0, 0, 0, 2, 0, 0, 0, 2, 0);
  const out = quarterThin({ p, n: p.map(() => 0), c: p.map(() => 1) }, 0.1);
  assert.equal(out.p.length % 9, 0);
  assert.equal(out.p.length, 9, 'only the large triangle is left');
  assert.ok(Math.max(...out.p) > 1.9);
});
