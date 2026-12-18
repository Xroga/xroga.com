import test from 'node:test';
import assert from 'node:assert/strict';
import { asReadingLines } from './readingLines';

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const structured = (body: string) => `## One\n\n${body}\n\n## Two\n\n- a point`;

test('a long paragraph becomes short spaced lines, with every word kept and no list made', () => {
  const input = structured('The empire’s economy rested on **conquest and slave labour** for centuries on end. When expansion stopped around 117 AD, the flow of new slaves and loot dried up quickly [1]. To pay the army, emperors debased the coinage again and again, e.g. the denarius.');
  const out = asReadingLines(input);
  assert.equal(out.split('\n\n').length, input.split('\n\n').length + 2);
  assert.deepEqual(words(out), words(input));
  assert.equal(asReadingLines(out), out);
});

test('writing, short paragraphs and code are left as written', () => {
  const story = '## The lighthouse\n\nShe woke early in the grey light of the morning. The sea was loud against the old stones below the house. He had gone before anyone could stop him.';
  assert.equal(asReadingLines(story), story);
  const short = structured('Rome did not fall in a day. It took centuries.');
  assert.equal(asReadingLines(short), short);
  const code = structured('```text\nOne. Two. Three.\n```');
  assert.equal(asReadingLines(code), code);
});
