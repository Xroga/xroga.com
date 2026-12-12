import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PICKER, SAVER, pickedElement, savedPicture, withPicker } from './picker';

test('the picker is added inside the page and its message names the element', () => {
  assert.equal(withPicker('<body><p>x</p></body>'), `<body><p>x</p>${PICKER}${SAVER}</body>`);
  new Function(PICKER.replace(/^<script>|<\/script>$/g, ''));
  assert.equal(pickedElement({ xrogaPicked: { path: 'header > h1', text: 'Welcome' } }), 'Change the element header > h1 showing “Welcome”');
  assert.equal(pickedElement({ other: 1 }), undefined);
});

test('the page can be saved as a picture or a PDF from the side panel', () => {
  const js = SAVER.replace(/^<script>|<\/script>$/g, '');
  new Function(js);
  assert.ok(js.includes('xrogaImage') && js.includes('xrogaPrint'));
  assert.equal(savedPicture({ xrogaSaved: 1, image: 'data:image/png;base64,AAAA' })?.image, 'data:image/png;base64,AAAA');
  assert.equal(savedPicture({ xrogaSaved: 1, image: 'javascript:alert(1)' }), undefined);
  assert.equal(savedPicture({ xrogaSaved: 1, imageFailed: true })?.failed, true);
  assert.equal(savedPicture({ image: 'data:image/png;base64,AA' }), undefined);
});
