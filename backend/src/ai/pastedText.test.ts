import assert from 'node:assert/strict';
import test from 'node:test';
import { withPasted } from './pastedText.js';

const file = (name: string, text: string) => ({ name, url: `data:text/markdown;base64,${Buffer.from(text).toString('base64')}` });

test('what was pasted joins the request; other files stay files', () => {
  const brief = file('brief.md', 'a document');
  const said = withPasted('Do this', [file('Pasted text.md', 'Build a shop with a cart'), brief]);
  assert.match(said.request, /^Do this\n\n[\s\S]*Build a shop with a cart$/);
  assert.deepEqual(said.rest, [brief]);
  assert.equal(said.pasted.length, 1);
  assert.equal(withPasted('Do this', [brief]).request, 'Do this');
  assert.equal(withPasted('', [file('Pasted text 2.md', 'only this')]).rest, undefined);
  assert.equal(withPasted('x', [file('Pasted text.md', 'a secret')], () => true).pasted.length, 0);
});
