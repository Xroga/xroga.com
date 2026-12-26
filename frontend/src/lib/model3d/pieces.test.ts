import assert from 'node:assert/strict';
import test from 'node:test';
import { mp4, mp4Head } from './film';
import { filmName, piecesOf } from './pieces';

test('the same film of the same model has the same name, and any change gives another', () => {
  const model = { size: [10, 20, 30], parts: [{ id: 'a', color: '#fff', positions: [0, 1, 2] }] }, name = filmName(model, { seconds: 4 }, 1920, 1080);
  assert.equal(filmName({ ...model, parts: [{ ...model.parts[0]!, positions: [0, 1, 2, 3, 4, 5] }] } as typeof model, { seconds: 4 }, 1920, 1080), name, 'more triangles of the same shape');
  assert.notEqual(filmName(model, { seconds: 4 }, 3840, 2160), name); assert.notEqual(filmName(model, { seconds: 5 }, 1920, 1080), name);
  assert.notEqual(filmName({ ...model, size: [10, 20, 31] }, { seconds: 4 }, 1920, 1080), name);
});
test('without storage on the device the pieces are kept while the page is open', async () => {
  const kept = await piecesOf('x'), piece = { data: Uint8Array.of(1, 2).buffer as ArrayBuffer, sizes: [2], keys: [true], head: Uint8Array.of(1), at: 1 };
  assert.equal(await kept.read(0), undefined); await kept.keep(0, piece); assert.deepEqual(await kept.read(0), piece); await kept.clear(); assert.equal(await kept.read(0), undefined);
});
test('a film put together from pieces is the same file, and one too large is refused', () => {
  const samples = [{ data: Uint8Array.of(1, 2, 3), key: true }, { data: Uint8Array.of(4), key: false }], head = Uint8Array.of(1, 100, 0, 51), whole = mp4(samples, head, 64, 36, 30), start = mp4Head([{ size: 3, key: true }, { size: 1, key: false }], head, 64, 36, 30);
  assert.deepEqual([...whole], [...start, 1, 2, 3, 4]); assert.throws(() => mp4Head([{ size: 5e9, key: true }], head, 64, 36, 30), /too large/);
});
