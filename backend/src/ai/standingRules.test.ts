import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { condenseHistory } from './chatCompaction.js';
import { rulesIn, standingRules } from './standingRules.js';

test('rules are told from ordinary requests, in the languages people write in', () => {
  for (const rule of ['Never use red anywhere.', 'From now on answer in short sentences.', "Don't add any library", 'Avoid gradients on the site', 'The totals must include 18 percent GST',
    'हमेशा हिंदी में जवाब दो।', 'लाल रंग कभी मत लगाना', 'laal rang kabhi mat use karna', 'ہمیشہ اردو میں لکھو', 'No uses azul nunca', 'Benutze niemals Rot']) assert.deepEqual(rulesIn(rule), [rule], rule);
  for (const plain of ['Make the title blue', "I don't know why it fails", 'Add a dark mode toggle', 'Should it always be blue?', 'शीर्षक नीला करो', 'turn 12', 'What must I do?']) assert.deepEqual(rulesIn(plain), [], plain);
});

test('code, quotes and long pasted text set no rule', () => {
  assert.deepEqual(rulesIn('Fix this:\n```js\n// never call this twice\n```\n> always be closing\n' + 'x '.repeat(300) + 'never'), []);
});

test('each rule is kept once, and the newest when there is not room for all', () => {
  assert.deepEqual(standingRules(['Never use red.', 'Always add tests.', 'never use  RED.']), ['Always add tests.', 'never use  RED.']);
  const many = Array.from({ length: 100 }, (_, i) => `Never use colour number ${i} on the page.`);
  const kept = standingRules(many, 400);
  assert.equal(kept.at(-1), many.at(-1));
  assert.ok(kept.join('').length <= 400);
});

test('a rule in the middle of a long chat, past the first words of its message, still reaches the model', () => {
  const turns = Array.from({ length: 160 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: `turn ${i} ` + 'words '.repeat(300) }));
  turns[70] = { role: 'user', content: 'Here is some background about my shop. '.repeat(8) + 'Never mention our supplier by name.' };
  turns[71] = { role: 'assistant', content: 'You must always reply to me.' };
  const [note] = condenseHistory(turns);
  assert.match(note!.content, /in their own words[^\n]*\n- Never mention our supplier by name\./);
  assert.doesNotMatch(note!.content.split('What followed')[0]!, /You must always reply/, 'only the person sets rules');
});

test('the browser holds the same copy', () => {
  assert.equal(readFileSync(new URL('../../../frontend/src/lib/standingRules.ts', import.meta.url), 'utf8'), readFileSync(new URL('./standingRules.ts', import.meta.url), 'utf8'));
});
