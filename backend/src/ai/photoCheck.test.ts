import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pictureSize, realPhotos, worthShowing } from './photoCheck.js';
import { resolvePictureBlocks } from './answerPictures.js';

const png = (width: number, height: number, length: number) => {
  const bytes = Buffer.alloc(length);
  bytes.writeUInt32BE(0x89504e47, 0); bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
};

test('only junk is removed: tiny swatches, empty files and non-pictures', () => {
  assert.equal(worthShowing(png(80, 80, 942), 'image/png'), false);
  assert.equal(worthShowing(png(60, 60, 1262), 'image/png'), false);
  assert.equal(worthShowing(Buffer.alloc(300, 1), 'image/webp'), false);
  assert.equal(worthShowing(Buffer.alloc(20_000), 'text/html'), false);
});

test('pictures of every kind and shape are shown', () => {
  assert.equal(worthShowing(png(120, 120, 900), 'image/png'), true);
  assert.equal(worthShowing(png(1800, 200, 20_000), 'image/png'), true);
  assert.equal(worthShowing(png(400, 400, 1_200), 'image/png'), true);
  assert.equal(worthShowing(Buffer.alloc(40_000, 1), 'image/gif'), true);
  assert.equal(worthShowing(Buffer.alloc(4_000, 1), 'image/svg+xml'), true);
});

test('a jpeg size is read from its frame', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x03, 0x20, 0x01, 0x00, 0x00]);
  assert.deepEqual(pictureSize(jpeg), { width: 800, height: 600 });
});

test('only the proven bad picture is removed, and the answer drops its line', async () => {
  const pictures = [
    { id: 'pic-1', url: 'https://a.example.com/black.png', about: 'x', page: 'https://a.example.com/p' },
    { id: 'pic-2', url: 'https://a.example.com/photo.png', about: 'y', page: 'https://a.example.com/p' },
    { id: 'pic-3', url: 'https://a.example.com/unreachable.png', about: 'z', page: 'https://a.example.com/p' },
  ];
  const kept = await realPhotos(pictures, async url => {
    if (url.includes('unreachable')) throw new Error('refused');
    return { statusCode: 200, bytes: url.includes('black') ? png(80, 80, 942) : png(900, 900, 50_000), contentType: 'image/png', finalUrl: url };
  });
  assert.deepEqual(kept.map(picture => picture.id), ['pic-2', 'pic-3']);
  const shown = resolvePictureBlocks('```pictures\npic-1 | Swatch\npic-2 | Real\n```', kept);
  assert.doesNotMatch(shown, /black\.png|Swatch/);
  assert.match(shown, /photo\.png/);
});

test('answers check their pictures before showing them', () => {
  assert.match(readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8'), /realPhotos\(found\.pictures, pageRead, opts\.workspaceSearch\?\.signal\)/);
});
