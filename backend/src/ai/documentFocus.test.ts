import assert from 'node:assert/strict';
import { test } from 'node:test';
import { focusDocument } from './documentFocus.js';
import { prepareAttachments } from './attachments.js';

const filler = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i} about weather, travel and general notes that mean little here.`).join('\n\n');

test('a long file keeps its start and the parts about the question, in order, and says what is not shown', () => {
  const text = `Title page of the report\n\n${filler(300)}\n\nThe refund policy allows returns within 30 days of delivery.\n\n${filler(300)}`;
  const out = focusDocument(text, 'What is the refund policy for returns?', 6_000);
  assert.ok(out.length <= 6_000);
  assert.match(out, /^Title page/);
  assert.match(out, /refund policy allows returns within 30 days/);
  assert.match(out, /not shown/);
});

test('with nothing matching, the start of the file is kept as before; a short file is untouched', () => {
  const text = filler(400);
  assert.equal(focusDocument(text, 'zebra quantum', 5_000), text.slice(0, 5_000));
  assert.equal(focusDocument('short', 'anything', 5_000), 'short');
});

test('attached files over the share are cut around the question, not at the start', async () => {
  const big = `${filler(2_000)}\n\nThe warranty lasts seven years for the compressor.\n\n${filler(2_000)}`;
  const url = `data:text/plain;base64,${Buffer.from(big).toString('base64')}`;
  const prepared = await prepareAttachments([{ url, name: 'manual.txt' }], { maxDocChars: 20_000, question: 'How long is the warranty on the compressor?' });
  assert.match(prepared.documentBlock, /warranty lasts seven years/);
  const plain = await prepareAttachments([{ url, name: 'manual.txt' }], { maxDocChars: 20_000 });
  assert.doesNotMatch(plain.documentBlock, /warranty lasts seven years/);
});
