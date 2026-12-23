import assert from 'node:assert/strict';
import test from 'node:test';

import { shapeEarlier } from './store';

test('notes never push a part of the conversation out, and the server takes what is sent', () => {
  const chat = ['Person: all that came before', 'Person: make it blue', 'You: done', 'Fact: found on the web'];
  const sent = shapeEarlier(['checkpoint', 'already built', 'how to run it'], chat);
  assert.deepEqual(sent.slice(1), chat);
  assert.match(sent[0]!, /checkpoint[\s\S]*already built[\s\S]*how to run it/);
  assert.ok(sent.length <= 6);
  assert.deepEqual(shapeEarlier([], []), []);
});
