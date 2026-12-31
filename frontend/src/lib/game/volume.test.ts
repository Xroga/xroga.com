import assert from 'node:assert/strict';
import test from 'node:test';
import { densityGrid } from './volume.js';

test('the density cube wraps round without a seam and a seed keeps its cube', () => {
  const side = 24, grid = densityGrid(side, 5), at = (x: number, y: number, z: number) => grid[z * side * side + y * side + x];
  assert.deepEqual(densityGrid(side, 5), grid);
  assert.notDeepEqual(densityGrid(side, 6), grid);
  let across = 0, inside = 0;
  for (let y = 0; y < side; y += 1) for (let z = 0; z < side; z += 1) { across += Math.abs(at(0, y, z) - at(side - 1, y, z)); inside += Math.abs(at(11, y, z) - at(12, y, z)); }
  assert.ok(across < inside * 1.6, `${across} across the seam, ${inside} inside`);
});
