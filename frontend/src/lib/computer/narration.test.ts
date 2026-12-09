import assert from 'node:assert/strict';
import test from 'node:test';
import { stepLabel, summarizeSteps } from './narration';

test('steps get short present and past lines, whatever the path length', () => {
  const label = stepLabel('read', { path: 'C:/Users/hp/Documents/site/src/store.ts' });
  assert.deepEqual(label, { doing: 'Reading store.ts', did: 'Read store.ts', kind: 'read', icon: 'file-code' });
  assert.equal(stepLabel('run', { command: 'winget list --upgrade-available --accept-source-agreements --disable-interactivity' }).did.length < 60, true);
  assert.equal(stepLabel('save_build', { to: 'D:\site' }).kind, 'build');
  assert.equal(stepLabel('browser', { task: 'x' }).kind, 'browser');
});

test('a short first-person line from the model is shown while the step runs, a long one is not', () => {
  assert.equal(stepLabel('list', { path: 'C:/Downloads' }, "I'm in the Downloads folder, looking for the invoice.").doing, "I'm in the Downloads folder, looking for the invoice");
  assert.equal(stepLabel('list', { path: 'C:/Downloads' }, 'x'.repeat(200)).doing, 'Opening Downloads');
});

test('the ending line counts what was done, like "Ran 9 commands, read 2 places"', () => {
  assert.equal(summarizeSteps([]), '');
  assert.equal(summarizeSteps([...Array(9).fill('command'), 'read', 'read']), 'Ran 9 commands, read 2 places');
  assert.equal(summarizeSteps(['build', 'look', 'look']), 'Looked at the screen 2 times, saved the project');
});
