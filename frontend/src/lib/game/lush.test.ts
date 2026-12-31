import test from 'node:test';
import assert from 'node:assert/strict';
import { VEG_KINDS, vegDetail, vegMips, vegNoise, vegScatter, vegSkeleton, vegFarTrees } from './lush.js';

test('a tree is the same for the same seed and different for another', () => {
  assert.deepEqual(vegSkeleton('oak', 4), vegSkeleton('oak', 4));
  assert.notDeepEqual(vegSkeleton('oak', 4).sprays, vegSkeleton('oak', 5).sprays);
});

test('every kind has a tapering trunk, many branches and leaves up in its crown', () => {
  for (const [kind, set] of Object.entries(VEG_KINDS) as [string, { high: number }][]) {
    const tree = vegSkeleton(kind, 2), trunk = tree.limbs.find((l) => l.tier === 0)!;
    assert.ok(tree.limbs.length > 20, kind);
    assert.ok(tree.sprays.length > 150 && tree.sprays.length < 700, `${kind} ${tree.sprays.length}`);
    assert.ok(trunk.radii[0]! > trunk.radii.at(-1)!);
    assert.equal(trunk.flex[0], 0);
    assert.ok(tree.high > set.high * 0.6 && tree.high < set.high * 1.7, `${kind} ${tree.high}`);
    assert.ok(tree.sprays.every((s) => s.at.every(Number.isFinite) && s.at[1]! > 0.5 && s.flex >= 0 && s.flex <= 1), kind);
  }
});

test('growth keeps its distance, stays inside and leaves the cleared places empty', () => {
  const places = vegScatter(120, 80, 3, { apart: 3, clear: [{ x: 0, z: 0, r: 8 }], keep: (x) => Math.abs(x - 20) > 2 });
  assert.ok(places.length > 60);
  for (const [i, a] of places.entries()) {
    assert.ok(Math.abs(a.x) <= 40 && Math.abs(a.z) <= 40 && Math.hypot(a.x, a.z) >= 8 && Math.abs(a.x - 20) > 2);
    for (const b of places.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 3);
  }
});

test('detail falls with distance and noise stays between 0 and 1', () => {
  assert.deepEqual([vegDetail(3), vegDetail(30), vegDetail(200)], [0, 1, 2]);
  for (let i = 0; i < 300; i += 1) { const v = vegNoise(i * 0.37, i * 0.11, i * 0.05, 7); assert.ok(v >= 0 && v <= 1); }
});

test('smaller copies of a leaf picture keep about as much of it showing', () => {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) data[(y * size + x) * 4 + 3] = ((x >> 3) + (y >> 3)) % 3 === 0 ? 255 : 0;
  const share = (d: Uint8Array) => d.filter((v, i) => i % 4 === 3 && v > 110).length / (d.length / 4);
  const mips = vegMips(data, size);
  assert.equal(mips.length, 7);
  for (const m of mips.slice(1, 4)) assert.ok(Math.abs(share(m.data) - share(data)) < 0.15, `${m.width}: ${share(m.data)}`);
});

test('far trees stand only beyond the walked square and keep paths free', () => {
  const far = vegFarTrees(120, 3, { keep: (x: number) => Math.abs(x) > 3 });
  assert.ok(far.length > 800, `${far.length} trees`);
  assert.ok(far.every((t: { x: number; z: number }) => Math.max(Math.abs(t.x), Math.abs(t.z)) > 60 && Math.abs(t.x) > 3));
});
