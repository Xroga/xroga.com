import assert from 'node:assert/strict';
import test from 'node:test';
import { PICTURE_INDEX_NAME } from './pictures';
import { plannedMedia } from './workspace';

const words = (file: { url: string }) => decodeURIComponent(escape(atob(file.url.split(',')[1])));

test('a new file needs no earlier files and no words that anyone listed', async () => {
  for (const wish of ['ek chhota sa shaadi ka card chahiye', 'quiero algo bonito para colgar en la puerta', '誕生日の短い映像がほしい']) {
    const files = await plannedMedia('make', wish, [], [{ name: 'old.png', type: 'image/png', pictureId: 'P9' }]);
    assert.deepEqual(files.map(one => one.name), [PICTURE_INDEX_NAME]);
    assert.ok(!words(files[0]).includes('P9'));
  }
});

test('a change to files that this page no longer holds says so instead of pretending', async () => {
  const [list] = await plannedMedia('change', 'warmer please', [], [{ name: 'old.png', type: 'image/png', pictureId: 'P9' }]);
  assert.match(words(list), /ask for the file again/i);
});

test('media about a build goes on without a picture when none can be taken', async () => {
  const files = await plannedMedia('build', 'show it off', [], [], async () => { throw new Error('no build'); });
  assert.equal(files.length, 1);
});
