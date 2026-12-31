import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-expect-error plain script, no types
import { gradePixels, readCube } from './finish.js';

test('a film grade of its own changes pixels as a colourist would, and reads a .cube table', () => {
  const pixel = () => Uint8ClampedArray.from([120, 100, 80, 255]);
  assert.deepEqual([...gradePixels(pixel(), {})], [120, 100, 80, 255]);
  const lifted = gradePixels(pixel(), { lift: 0.2 }), grey = gradePixels(pixel(), { saturation: 0 }), cold = gradePixels(pixel(), { temperature: -1 });
  assert.ok(lifted[0] > 120 && lifted[2] > 80);
  assert.ok(grey[0] === grey[1] && grey[1] === grey[2]);
  assert.ok(cold[0] < 120 && cold[2] > 80);
  const corners = [];
  for (let b = 0; b < 2; b += 1) for (let g = 0; g < 2; g += 1) for (let r = 0; r < 2; r += 1) corners.push(`${1 - r} ${1 - g} ${1 - b}`);
  const cube = `TITLE "swap"\nLUT_3D_SIZE 2\n${corners.join('\n')}\n`;
  assert.equal(readCube(cube).size, 2);
  assert.equal(readCube('not a table'), null);
  assert.deepEqual([...gradePixels(Uint8ClampedArray.from([250, 5, 250, 255]), { cube })], [0, 255, 0, 255]);
});
