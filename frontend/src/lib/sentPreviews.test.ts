import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showSentPreviews } from './sentPreviews';
import { cardsFor, showCards } from './video/cards';

const picture = (name: string) => new File(['x'], name, { type: 'image/png' });

test('a sent picture keeps a small copy beside its name, also when it was renamed to be smaller', async () => {
  const shrunk = { name: 'photo.jpg', mimeType: 'image/jpeg' };
  const notes = { name: 'notes.txt', mimeType: 'text/plain' };
  await showSentPreviews([shrunk, notes], [picture('photo.png')], async () => 'data:image/jpeg;base64,AA');
  assert.deepEqual(cardsFor(shrunk), [{ name: 'photo.jpg', type: 'image/jpeg', thumbnail: 'data:image/jpeg;base64,AA' }]);
  assert.deepEqual(cardsFor(notes), [{ name: 'notes.txt', type: 'text/plain' }]);
});

test('an attachment that lists nothing stays unlisted, and an undrawable picture keeps its name', async () => {
  const hidden = { name: 'evidence.jpg' }, plain = { name: 'a.png', mimeType: 'image/png' };
  showCards(hidden, []);
  await showSentPreviews([hidden, plain], [picture('a.png')], async () => undefined);
  assert.deepEqual(cardsFor(hidden), []);
  assert.deepEqual(cardsFor(plain), [{ name: 'a.png', type: 'image/png' }]);
});

test('every picture of a large message keeps its own small copy, drawn smaller when there are many', async () => {
  const files = Array.from({ length: 25 }, (_, at) => picture(`p${at}.png`)), sent = files.map((file) => ({ name: file.name, mimeType: file.type })), sides = new Set<number | undefined>();
  await showSentPreviews(sent, files, async (file, side) => { sides.add(side); return `data:${file.name}`; });
  sent.forEach((one) => assert.equal(cardsFor(one)?.[0]?.thumbnail, `data:${one.name}`));
  assert.deepEqual([...sides], [180]);
});
