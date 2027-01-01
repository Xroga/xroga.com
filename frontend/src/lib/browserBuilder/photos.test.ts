import assert from 'node:assert/strict';
import test from 'node:test';
import { findPhotos } from '../site/scenes.js';

const page = (title: string, width: number, height: number) => ({ title, thumbnail: { url: `//thumb.wikimedia.org/x/thumb/a/${title.slice(5)}/60px-${title.slice(5)}?utm=1`, width, height } });
const answers = (pages: unknown[], calls: string[]) => (async (url: string) => {
  calls.push(url);
  const body = url.includes('/search/page') ? { pages } : url.includes('wikipedia.org') ? { query: { pages: { 1: { title: 'File:Red car.jpg', imageinfo: [{ extmetadata: { Artist: { value: '<a href="x">A. Maker</a>' }, LicenseShortName: { value: 'CC0' } } }] } } } } : { results: [] };
  return { ok: true, json: async () => body };
}) as unknown as typeof fetch;

test('photographs come from the archive, large, wide, and credited', async () => {
  const calls: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = answers([page('File:Red car.jpg', 60, 40), page('File:Tall car.jpg', 40, 60)], calls);
  try {
    const found = await findPhotos('red sports car', { count: 1 });
    assert.equal(found.length, 1);
    assert.equal(found[0].url, 'https://thumb.wikimedia.org/x/thumb/a/Red car.jpg/1920px-Red car.jpg');
    assert.equal(found[0].credit, 'A. Maker, CC0');
    assert.ok(!calls.some((url) => url.includes('openverse')));
  } finally { globalThis.fetch = real; }
});
