import assert from 'node:assert/strict';
import test from 'node:test';
import { surfacePixels } from './look.js';

test('a surface is the same every time, differs by kind, and tiles without a seam', () => {
  const a = surfacePixels('concrete', 64), b = surfacePixels('concrete', 64), brick = surfacePixels('brick', 64);
  assert.deepEqual(a.colour, b.colour);
  assert.notDeepEqual(a.colour, brick.colour);
  let inside = 0, seam = 0;
  for (let y = 0; y < 64; y += 1) { inside += Math.abs(a.colour[y * 256 + 124] - a.colour[y * 256 + 128]); seam += Math.abs(a.colour[y * 256 + 252] - a.colour[y * 256]); }
  assert.ok(seam < inside * 1.8, `seam ${seam} inside ${inside}`);
});
