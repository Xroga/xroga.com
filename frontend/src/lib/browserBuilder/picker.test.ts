import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAVER, savedPicture, withSaver } from './picker';

test('the save script is added inside the page and does nothing until asked', () => {
  assert.equal(withSaver('<body><p>x</p></body>'), `<body><p>x</p>${SAVER}</body>`);
  assert.equal(withSaver('<p>x</p>'), `<p>x</p>${SAVER}`);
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
