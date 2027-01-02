import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameNote, readBuilderStep } from './browserBuilderStep.js';

test('invented names start from a letter drawn by chance, so builds do not share one name', () => {
  assert.match(nameNote(() => 0), /beginning with B;/);
  assert.match(nameNote(() => 0.999), /beginning with Z;/);
  assert.match(nameNote(), /never Aurelis/);
  assert.match(nameNote(), /use a name the request or the plan already gives/);
});

test('every writer of one build is given one brand', () => {
  const plan = readBuilderStep('plan', JSON.stringify({ steps: ['Write the site'], brand: 'Vantor', agreement: 'Colours #111 and #eee.', parts: [{ files: ['index.html'] }, { files: ['cars.html'] }] }));
  assert.ok(plan && 'plan' in plan);
  assert.match(plan.agreement ?? '', /^The brand is “Vantor”: exactly this name/);
  assert.match(plan.agreement ?? '', /Colours #111/);
});
