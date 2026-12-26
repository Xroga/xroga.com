import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { MODELS } from '../../../public/local-ai/models.js';
import { checksum, halfToNumber, numberToHalf, people, sized, tiles } from '../../../public/local-ai/maths.js';

test('a downloaded file is checked with the published kind of checksum', () => {
  const bytes = Uint8Array.from({ length: 200_003 }, (_, i) => (i * 131) & 255), sum = checksum();
  sum.add(bytes.subarray(0, 77)); sum.add(bytes.subarray(77, 100_000)); sum.add(bytes.subarray(100_000));
  assert.equal(sum.end(), createHash('sha256').update(bytes).digest('hex'));
});
test('every model is pinned to one version, large files have a checksum, and each names its licence', () => {
  for (const [id, model] of Object.entries(MODELS) as Array<[string, { repo: string; revision: string; licence: string; files: Array<[string, number, string?]> }]>) {
    assert.match(model.revision, /^[0-9a-f]{40}$/, id); assert.ok(model.licence, id);
    for (const [path, size, sum] of model.files) if (/\.onnx|_data$/.test(path)) assert.match(sum ?? '', /^[0-9a-f]{64}$/, `${id} ${path} ${size}`);
  }
});
test('half numbers keep their value, tiles cover everything, and voices are told apart', () => {
  for (const value of [0, 1, -2.5, 0.333, 65504]) assert.ok(Math.abs(halfToNumber(numberToHalf(value)) - value) <= Math.abs(value) / 1000);
  for (const size of [100, 192, 193, 500, 1001]) { const all = tiles(size, 192, 12); assert.equal(all[0], 0); assert.ok(all.at(-1)! + 192 >= size); all.slice(1).forEach((at: number, i: number) => assert.ok(at - all[i]! <= 168)); }
  assert.equal(new Set(people([[1, 0], [0.98, 0.1], [0, 1], [0.05, 0.99]].map((print, stretch) => ({ print, stretch, seconds: 1 })))).size, 2);
  assert.equal(sized({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(90) }, [0, 0, 2, 2], 4, 4)[5], 90);
});
