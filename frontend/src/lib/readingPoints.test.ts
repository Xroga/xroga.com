import test from 'node:test';
import assert from 'node:assert/strict';
import { asReadingPoints } from './readingPoints';

const words = (text: string) => text.replace(/^- /gm, '').split(/\s+/).filter(Boolean);
const structured = (body: string) => `## One\n\n${body}\n\n## Two\n\n- a point`;

test('a long paragraph becomes a lead sentence and points, with every word kept', () => {
  const input = structured('Historians disagree. Some stress **decline. And collapse** overall [1]. Others, e.g. Brown, see change. The East lasted until 1453.');
  const out = asReadingPoints(input);
  assert.ok(out.includes('Historians disagree.\n\n- Some stress **decline. And collapse** overall [1].\n- Others, e.g. Brown, see change.\n- The East'));
  assert.deepEqual(words(out), words(input));
  assert.equal(asReadingPoints(out), out);
});

test('a paragraph stacked under another becomes points, in any script', () => {
  const out = asReadingPoints(structured('पहला वाक्य यहाँ है।\n\nदूसरा वाक्य। तीसरा वाक्य।'));
  assert.ok(out.includes('पहला वाक्य यहाँ है।\n\n- दूसरा वाक्य।\n- तीसरा वाक्य।'));
});

test('writing, short answers and code are left as written', () => {
  const story = '## The lighthouse\n\nShe woke. The sea was loud. He had gone.\n\nShe waited. Nothing came. Night fell.';
  assert.equal(asReadingPoints(story), story);
  const plain = 'One. Two. Three.';
  assert.equal(asReadingPoints(plain), plain);
  const code = structured('```text\nOne. Two. Three.\n```');
  assert.equal(asReadingPoints(code), code);
});
