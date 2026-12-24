import assert from 'node:assert/strict';
import test from 'node:test';
import { showCards } from './cards';
import { keepPicture, PICTURE_INDEX_NAME } from './pictures';
import { fileTools } from './workspace';

const read = (url: string) => Buffer.from(url.split(',')[1]!, 'base64').toString();
test('the file tools come without any known word in the message', async () => {
  const [list] = await fileTools([], [], 'Hazme una felicitación animada para mi abuela');
  assert.equal(list!.name, PICTURE_INDEX_NAME);
  assert.match(read(list!.url), /Nothing is attached/);
});
test('a picture of this message is the one worked on', async () => {
  const id = keepPicture(new File([new Uint8Array([1])], 'niño.png', { type: 'image/png' })), sent = { url: 'data:image/png;base64,AQ==', mimeType: 'image/png', name: 'niño.png' };
  showCards(sent, [{ name: 'niño.png', type: 'image/png', pictureId: id }]);
  const list = await fileTools([sent], [], 'quita a la persona de la izquierda');
  assert.equal(list.length, 1);
  assert.ok(read(list[0]!.url).includes(id));
});
