import assert from 'node:assert/strict';
import test from 'node:test';
import { recall } from './recall';
import { newBuildSession } from './loop';
import { changeOf } from './projects';
import { givenWithBuild } from './given';

const same = (item: string) => item;

test('a short list is sent whole', () => {
  assert.deepEqual(recall(['a', 'b', 'c'], same, 'anything', 5), ['a', 'b', 'c']);
});

test('an old requirement that bears on the request comes back, in order, with the first and the latest', () => {
  const asked = ['A bakery site', ...Array.from({ length: 30 }, (_, i) => `small tweak number ${i}`)];
  asked[8] = 'Footer colours must be forest green and cream, with the logo on the left';
  const sent = recall(asked, same, 'Make the header use the same forest green and cream colours as the footer', 11);
  assert.equal(sent[0], 'A bakery site');
  assert.equal(sent[1], asked[8], 'the colour requirement from long ago is recalled');
  assert.deepEqual(sent.slice(-11), asked.slice(-11));
  assert.equal(sent.length, 13);
});

test('older items that share nothing distinctive with the request stay out', () => {
  const asked = ['first', ...Array.from({ length: 30 }, (_, i) => `entry ${i} about pricing table`)];
  const sent = recall(asked, same, 'Add a dark mode toggle', 5);
  assert.deepEqual(sent, ['first', ...asked.slice(-5)]);
});

test('a requirement far up the chat reaches the builder with the new request', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i}` }));
  history[10] = { role: 'user', content: 'The invoice totals must include 18 percent GST shown on a separate line' };
  const given = givenWithBuild(history, undefined, undefined, 'Show GST on the invoice totals page as well');
  assert.match(given?.material ?? '', /18 percent GST/);
  assert.match(given?.material ?? '', /turn 39/);
  history[12] = { role: 'user', content: 'The invoice page looks good with the bigger logo' };
  assert.doesNotMatch(givenWithBuild(history)?.material ?? '', /bigger logo/, 'without a request, only the first and the latest turns go');
});

test('a rule given long ago goes with every later request, whatever that is about', () => {
  const history = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i}` }));
  history[10] = { role: 'user', content: 'Looks nice. Never use red anywhere. Now the menu' };
  history[11] = { role: 'assistant', content: 'I will always do that.' };
  const material = givenWithBuild(history, undefined, undefined, 'Add a contact form')?.material ?? '';
  assert.match(material, /own words[^\n]*\n- Never use red anywhere\.\n/);
  assert.doesNotMatch(material, /I will always/);
  const asked = ['A shop', 'Never use red anywhere', ...Array.from({ length: 30 }, (_, i) => `tweak ${i}`)];
  const from = { ...newBuildSession('1', 'last tweak'), files: { 'a.html': 'x' }, all: asked };
  assert.ok(changeOf(from, 'p', 'Add a contact form').history!.includes('Never use red anywhere'));
});
