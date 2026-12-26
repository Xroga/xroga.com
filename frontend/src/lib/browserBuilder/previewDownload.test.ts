import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAVER } from './picker';
import { DOWNLOAD_BRIDGE, previewFile } from './previewDownload';

test('every preview carries the hand-over script, and it is valid script', () => {
  assert.ok(SAVER.includes(DOWNLOAD_BRIDGE));
  new Function(DOWNLOAD_BRIDGE);
});

test('only a sealed preview hands over a file, under a name that is only a name', () => {
  const file = new Blob(['film']);
  assert.equal(previewFile('https://elsewhere.example', { xrogaFile: 1, name: 'a.mp4', file }), undefined);
  assert.equal(previewFile('null', { xrogaFile: 1, name: 'a.mp4', file: 'text' }), undefined);
  assert.equal(previewFile('null', { xrogaFile: 1, name: '../..\\my:film.mp4', file })?.name, 'my-film.mp4');
  assert.equal(previewFile('null', { xrogaFile: 1, name: '', file })?.name, 'file');
});
