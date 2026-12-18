import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeWrittenPrompt, shownThingsRule } from './nativeOpenUiPrompt.js';

test('the answer is told to show figures people compare and to give each pasteable piece its own writing card', () => {
  for (const text of [nativeWrittenPrompt(false), nativeWrittenPrompt(true)]) {
    assert.match(text, /quantities, prices, totals or other figures the reader will compare or check/);
    assert.match(text, /each part in its own writing fence/);
    assert.match(text, /never marked text/);
    assert.doesNotMatch(text, /in one code block marked text/);
  }
});

test('the writer must show videos itself, give three or four, and mark priority with green and orange', () => {
  assert.ok(/you must add a code block marked videos/.test(shownThingsRule));
  assert.ok(/five to ten different ones/.test(shownThingsRule));
  assert.ok(/tags: Watch this first \| Also worth watching/.test(shownThingsRule));
  for (const text of [nativeWrittenPrompt(false), nativeWrittenPrompt(true)]) {
    assert.ok(/green for the best choice, orange for an acceptable one, red for one to stay away from/.test(text));
  }
});

test('buying covers tickets, trips and stays too, with photos, priority cards and a closing cost calculator', () => {
  for (const text of [nativeWrittenPrompt(false), nativeWrittenPrompt(true)]) {
    assert.ok(/a flight or other ticket, a trip, a stay/.test(text));
    assert.ok(/the destination, the hotel or the airline/.test(text));
    assert.ok(/# \{check green\} Exact name \| Best choice/.test(text));
    assert.ok(/never for merely costing more/.test(text));
    assert.ok(/finish with one calculator block/.test(text));
  }
});

test('searched and unsearched answers are held to the same reading shape, read last', async () => {
  const { readingShapeRule, nativeWrittenPrompt } = await import('./nativeOpenUiPrompt.js');
  const { researchSynthesisPrompt } = await import('./prompts.js');
  assert.ok(nativeWrittenPrompt(true).endsWith(readingShapeRule));
  assert.ok(nativeWrittenPrompt(false).endsWith(readingShapeRule));
  assert.ok(researchSynthesisPrompt('how to renew a passport', '[1] page').endsWith(readingShapeRule));
  assert.ok(!researchSynthesisPrompt('price of gold today', '[1] page', true).includes(readingShapeRule));
});

