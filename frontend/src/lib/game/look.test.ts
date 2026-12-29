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

test('any surface can be described, not only named: patterns differ, tile and can glow', () => {
  const seen = new Set<string>();
  for (const pattern of ['tiles', 'brick', 'cells', 'hex', 'scales', 'weave', 'waves', 'veins']) {
    const made = surfacePixels({ a: '#88aacc', b: '#223344', pattern, count: [4, 4] }, 64);
    let inside = 0, seam = 0;
    for (let y = 0; y < 64; y += 1) { inside += Math.abs(made.colour[y * 256 + 124] - made.colour[y * 256 + 128]); seam += Math.abs(made.colour[y * 256 + 252] - made.colour[y * 256]); }
    assert.ok(seam <= inside * 2.5 + 64 * 12, `${pattern} seam ${seam} inside ${inside}`);
    seen.add(made.colour.join());
  }
  assert.equal(seen.size, 8);
  assert.ok(surfacePixels('lava', 64).glow.some((value: number, at: number) => at % 4 === 0 && value === 255));
  assert.equal(surfacePixels('concrete', 64).glow, null);
});
