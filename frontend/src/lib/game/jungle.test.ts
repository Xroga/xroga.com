import test from 'node:test';
import assert from 'node:assert/strict';
import { jungleLayout, jungleHeight, JUNGLE_HOURS } from './jungle.js';

test('the same seed gives the same jungle, another seed another', () => {
  assert.deepEqual(jungleLayout({ seed: 4 }), jungleLayout({ seed: 4 }));
  assert.notDeepEqual(jungleLayout({ seed: 4 }).trees, jungleLayout({ seed: 5 }).trees);
});

test('the middle stays open to start in and nothing stands inside anything', () => {
  const { obstacles, trees, logs, boulders } = jungleLayout({ seed: 2 });
  assert.ok(trees.length > 20 && logs.length > 0 && boulders.length > 0);
  for (const o of obstacles) assert.ok(Math.hypot(o.x, o.z) > 4, `something stands at ${o.x}, ${o.z}`);
  for (const [i, a] of trees.entries()) for (const b of trees.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r);
});

test('the ground is gentle and the hours are complete', () => {
  for (let x = -40; x <= 40; x += 3) for (let z = -40; z <= 40; z += 3) assert.ok(Math.abs(jungleHeight(x, z, 3)) < 2);
  for (const hour of Object.values(JUNGLE_HOURS) as { sun: number[] }[]) assert.ok(hour.sun[1] > 0.3);
});
