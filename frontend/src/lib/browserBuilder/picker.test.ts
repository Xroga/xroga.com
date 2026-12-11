import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PICKER, pickedElement, withPicker } from './picker';

test('the picker is added inside the page and its message names the element', () => {
  assert.equal(withPicker('<body><p>x</p></body>'), `<body><p>x</p>${PICKER}</body>`);
  new Function(PICKER.replace(/^<script>|<\/script>$/g, ''));
  assert.equal(pickedElement({ xrogaPicked: { path: 'header > h1', text: 'Welcome' } }), 'Change the element header > h1 showing “Welcome”');
  assert.equal(pickedElement({ other: 1 }), undefined);
});
