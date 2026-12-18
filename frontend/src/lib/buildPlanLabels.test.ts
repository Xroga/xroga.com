import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildTodosForPrompt } from './buildDefaultTodos';

test('a build plan names each step once, in plain words', () => {
  for (const prompt of ['Build a timer website', 'change the colour']) {
    const labels = buildTodosForPrompt(prompt, { hasSelectedRepo: false }).map(step => step.label);
    assert.equal(new Set(labels).size, labels.length, prompt);
    assert.doesNotMatch(labels.join(), /Request accepted|Editing files|Validating/);
  }
  assert.match(readFileSync(new URL('../components/activity/ProcessingSurface.tsx', import.meta.url), 'utf8'), /const DEFAULT_OPEN_MAX = 12;/);
});
