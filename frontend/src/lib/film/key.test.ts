import assert from 'node:assert/strict';
import test from 'node:test';
import { keyOut } from './finish.js';

test('a green screen goes, its shaded folds too, and the subject stays without a green rim', () => {
  const pixels = new Uint8ClampedArray([0, 208, 64, 255, 0, 130, 40, 255, 200, 40, 40, 255, 236, 236, 236, 255, 150, 200, 140, 255]);
  keyOut(pixels);
  assert.deepEqual([pixels[3], pixels[7], pixels[11], pixels[15]], [0, 0, 255, 255]);
  assert.ok(pixels[17] <= Math.max(pixels[16], pixels[18]));
});
