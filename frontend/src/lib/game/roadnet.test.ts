/* eslint-disable @typescript-eslint/no-explicit-any -- the module under test is a plain script */
import assert from 'node:assert/strict';
import test from 'node:test';
import { roadnetChains, roadnetEarthworks, roadnetGrade, roadnetLinks, roadnetPlan, roadnetSpline } from './roadnet.js';
import { terraLand } from './terraform.js';

const land = terraLand({ seed: 4, kind: 'hills', size: 600, detail: 193 });
const net = roadnetPlan(land, { seed: 4, towns: 5 });

test('a spline passes through its ends with even spacing', () => {
  const line = roadnetSpline([[0, 0], [30, 10], [60, 0], [90, 30]], { spacing: 3 });
  assert.ok(Math.hypot(line[0]![0]!, line[0]![1]!) < 1e-6);
  assert.ok(Math.hypot(line[line.length - 1]![0]! - 90, line[line.length - 1]![1]! - 30) < 1e-6);
  for (let i = 1; i < line.length; i += 1) assert.ok(Math.hypot(line[i]![0]! - line[i - 1]![0]!, line[i]![1]! - line[i - 1]![1]!) < 3.6);
});

test('links reach every place, with loops', () => {
  const links = roadnetLinks([[0, 0], [10, 0], [20, 5], [0, 30]], 1);
  assert.equal(links.length, 4);
  assert.equal(new Set(links.flat()).size, 4);
});

test('routes that share cells meet in one junction', () => {
  const chains = roadnetChains([[1, 2, 3, 4], [5, 3, 4]]);
  assert.equal(chains.filter((c: number[]) => c.includes(3)).length, 3);
});

test('the grade limit holds and floors are kept', () => {
  const links = [[0, 1, 10], [1, 2, 10], [2, 3, 10]];
  const level = roadnetGrade([0, 8, 0, 0], [-1e9, -1e9, -1e9, 3], links, 0.1);
  for (const [a, b, far] of links) assert.ok(Math.abs(level[a!]! - level[b!]!) <= far! * 0.1 + 1e-6);
  assert.ok(level[3]! >= 3);
});

test('the network has roads that are joined, limited in grade and banked', () => {
  assert.ok(net.roads.length >= 4);
  assert.ok(net.junctions.some((j: any) => j.roads.length >= 3));
  let banked = 0;
  for (const road of net.roads) {
    for (let i = 1; i < road.points.length; i += 1) {
      const a = road.points[i - 1], b = road.points[i];
      assert.ok(Math.abs(b.y - a.y) <= Math.max(0.5, b.s - a.s) * 0.095 + 0.02, `steep ${road.id} ${i}`);
      banked = Math.max(banked, Math.abs(b.bank));
    }
    const first = road.points[0];
    assert.ok(Math.abs(first.y - net.junctions[road.from].y) < 1e-6);
    assert.ok(Math.abs(first.bank) === 0);
  }
  assert.ok(banked > 0.01 && banked <= 0.11 + 1e-9);
});

test('after the earthworks the ground does not come up through the road', () => {
  roadnetEarthworks(land, net);
  let bad = 0, all = 0;
  for (const road of net.roads) for (const p of road.points) for (const out of [-3.5, 0, 3.5]) {
    const x = p.x + p.tz * out, z = p.z - p.tx * out;
    all += 1;
    if (land.height(x, z) > net.height(x, z) + 0.05) bad += 1;
  }
  assert.ok(bad / all < 0.02, `${bad} of ${all}`);
});
