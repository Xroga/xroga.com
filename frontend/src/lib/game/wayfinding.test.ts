import assert from 'node:assert/strict';
import { test } from 'node:test';
import { walker, wayfinder } from './wayfinding.js';

// A wall across the middle with one gap.
const wall = (x: number, z: number) => Math.abs(z) < 0.6 && !(x > 5 && x < 7.5);
const make = () => wayfinder({ minX: -10, minZ: -10, maxX: 10, maxZ: 10, cell: 0.5, blocked: wall });

test('the way goes through the gap in few corners and never through the wall', () => {
  const way = make().path({ x: -4, z: -6 }, { x: -4, z: 6 });
  assert.ok(way.length >= 2 && way.length <= 6, String(way.length));
  assert.deepEqual(way[way.length - 1], { x: -4, z: 6 });
  let from = { x: -4, z: -6 };
  for (const to of way) {
    for (let s = 0; s <= 40; s += 1) assert.ok(!wall(from.x + (to.x - from.x) * s / 40, from.z + (to.z - from.z) * s / 40));
    from = to;
  }
});

test('an open line is one step, and a sealed goal has no way', () => {
  assert.deepEqual(make().path({ x: -4, z: -6 }, { x: 4, z: -6 }), [{ x: 4, z: -6 }]);
  const sealed = wayfinder({ minX: -10, minZ: -10, maxX: 10, maxZ: 10, blocked: (_x: number, z: number) => Math.abs(z) < 1 });
  assert.deepEqual(sealed.path({ x: 0, z: -5 }, { x: 0, z: 5 }), []);
});

test('two walkers cross, arrive, stay out of walls and do not end up inside each other', () => {
  const finder = make(), a = walker(finder, { x: -4, z: -6 }), b = walker(finder, { x: -4, z: 6 });
  assert.ok(a.goTo({ x: -4, z: 6 }));
  assert.ok(b.goTo({ x: -4, z: -6 }));
  let closest = 99;
  for (let i = 0; i < 1500; i += 1) {
    a.step(1 / 60, [a, b]); b.step(1 / 60, [a, b]);
    assert.ok(!wall(a.position.x, a.position.z) && !wall(b.position.x, b.position.z));
    closest = Math.min(closest, Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z));
  }
  assert.ok(Math.hypot(a.position.x + 4, a.position.z - 6) < 0.5);
  assert.ok(Math.hypot(b.position.x + 4, b.position.z + 6) < 0.5);
  assert.ok(closest > 0.3, String(closest));
});
