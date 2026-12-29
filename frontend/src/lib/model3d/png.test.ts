import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { piecesFor } from './film';
import { pngOf } from './png';

const at = (x: number, y: number, i: number) => (x * 7 + y * 13 + i * 50 + ((x * y) % 5)) & 255;

test('a picture written in strips holds every point where it belongs', async () => {
  const width = 37, height = 23, seen: number[] = [];
  const file = Buffer.from(await (await pngOf(width, height, 5, (top, rows) => { seen.push(rows); return Uint8Array.from({ length: width * rows * 4 }, (_, k) => { const p = k >> 2; return k % 4 === 3 ? 255 : at(p % width, top + Math.floor(p / width), k % 4); }); })).arrayBuffer());
  assert.deepEqual(seen, [5, 5, 5, 5, 3]);
  assert.equal(file.subarray(1, 4).toString(), 'PNG'); assert.equal(file.readUInt32BE(16), width); assert.equal(file.readUInt32BE(20), height);
  const data: Buffer[] = []; let last = '';
  for (let k = 8; k < file.length;) { const long = file.readUInt32BE(k), name = file.toString('latin1', k + 4, k + 8); if (name === 'IDAT') data.push(file.subarray(k + 8, k + 8 + long)); last = name; k += long + 12; }
  assert.equal(last, 'IEND'); assert.equal(file.readUInt32BE(file.length - 4), 0xae426082);
  const lines = inflateSync(Buffer.concat(data)), row = width * 3 + 1, above = new Uint8Array(width * 3); assert.equal(lines.length, row * height);
  for (let y = 0; y < height; y += 1) { assert.equal(lines[y * row], 2); for (let k = 0; k < width * 3; k += 1) { above[k] = above[k]! + lines[y * row + 1 + k]!; assert.equal(above[k], at(Math.floor(k / 3), y, k % 3)); } }
});

test('a device that stops half-way is told, not given half a picture', async () => {
  await assert.rejects(pngOf(8, 8, 2, (top, rows) => { if (top > 3) throw new Error('stopped'); return new Uint8Array(8 * rows * 4); }), /stopped/);
});

test('no piece of a large picture or film is larger than Full HD, and together they cover it', () => {
  for (const [width, height] of [[1920, 1080], [2400, 1800], [3840, 2160], [7680, 4320], [7680, 5760], [1080, 1920]] as const) {
    const { across, down, w, h } = piecesFor(width, height);
    assert.ok(w <= 2048 && w * h <= 1920 * 1080 + w, `${width}x${height}: ${w}x${h}`); assert.ok(across * w >= width && down * h >= height && (across - 1) * w < width && (down - 1) * h < height);
  }
  assert.deepEqual(piecesFor(1920, 1080), { across: 1, down: 1, w: 1920, h: 1080 });
});
