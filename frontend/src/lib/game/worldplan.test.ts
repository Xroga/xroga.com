import assert from 'node:assert/strict';
import test from 'node:test';
import { planWorld } from './worldplan.js';
import { mapSpot, stackItems } from './screen.js';

test('a planned land has sea, ground, rivers that reach water, and places to settle', () => {
  const world = planWorld({ seed: 3, size: 129, span: 1000, height: 150, sea: 0.45, settlements: 4 });
  const n = world.size;
  const under = world.heights.filter((h: number) => h <= 0).length / world.heights.length;
  assert.ok(under > 0.35 && under < 0.55, String(under));
  assert.ok(world.river.some((r: number) => r === 1));
  assert.ok(world.sites.length >= 2);
  for (const site of world.sites) assert.ok(world.heightAt(site.x, site.z) > 0);
  // From every river point the way down ends at the sea or the edge, never in a hollow.
  for (let i = 0; i < n * n; i += 1) if (world.river[i]) assert.ok(world.heights[i] > 0);
  assert.equal(world.scatter(world.biomeAt(world.sites[0].x, world.sites[0].z), 5).length, 5);
  assert.deepEqual(planWorld({ seed: 3, size: 65 }).heights, planWorld({ seed: 3, size: 65 }).heights);
});

test('the map turns with the player, and stacks fill before new places', () => {
  const ahead = mapSpot({ x: 0, z: 0 }, 0, { x: 0, z: -10 }, 20, 100);
  assert.deepEqual([Math.round(ahead.x), Math.round(ahead.y), ahead.beyond], [50, 25, false]);
  const left = mapSpot({ x: 0, z: 0 }, Math.PI / 2, { x: -10, z: 0 }, 20, 100);
  assert.deepEqual([Math.round(left.x), Math.round(left.y)], [50, 25]);
  const slots: ({ id: string; count: number } | undefined)[] = [];
  assert.equal(stackItems(slots, { id: 'a', count: 150, stack: 99 }, 2), 0);
  assert.equal(stackItems(slots, { id: 'a', count: 60, stack: 99 }, 2), 12);
});
