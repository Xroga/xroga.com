import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showsSourcesInline } from './inlineCitations';

test('a second source list is only needed when the answer cites nothing itself', () => {
  for (const text of ['Price rose [1].', 'See [the guide](https://example.com/a).', 'Docs: https://example.com']) assert.equal(showsSourcesInline(text), true, text);
  for (const text of ['Price rose today.', 'Item [a] and step one.', 'array[i] = 2']) assert.equal(showsSourcesInline(text), false, text);
});
