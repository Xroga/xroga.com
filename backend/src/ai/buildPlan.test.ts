import test from 'node:test';
import assert from 'node:assert/strict';
import { planFrom, withoutPlan } from './buildPlan.js';

const reply = 'PLAN:\n- Page with the bill field and tip slider\n- Total updates as either changes\n- Layout that fits a phone\n\nHere is your tip calculator.\n\n## index.html\n```html\n<p>x</p>\n```';

test('the model plan is read from the head of the reply and kept out of the shown answer', () => {
  assert.deepEqual(planFrom(reply), ['Page with the bill field and tip slider', 'Total updates as either changes', 'Layout that fits a phone']);
  assert.ok(withoutPlan(reply).startsWith('Here is your tip calculator.'));
});

test('an unfinished list, a single step or a reply with no plan gives none', () => {
  assert.deepEqual(planFrom('PLAN:\n- One\n- Two\n'), []);
  assert.deepEqual(planFrom('PLAN:\n- Only one\n\nText'), []);
  assert.deepEqual(planFrom('Here is the page.'), []);
  assert.equal(withoutPlan('Here is the page.'), 'Here is the page.');
});

test('a plan as long as the work needs is read whole, and none of its lines leak into the answer', () => {
  const lines = Array.from({ length: 14 }, (_, at) => `- Part ${at + 1}`), long = `PLAN:\n${lines.join('\n')}\n\nHere it is.`;
  assert.equal(planFrom(long).length, 14);
  assert.equal(withoutPlan(long), 'Here it is.');
});
