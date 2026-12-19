import assert from 'node:assert/strict';
import test from 'node:test';
import { applyModelPlan, isModelStep, noteChecked, noteRepair, noteWritten, requestTitle } from './planNotes.ts';
import type { PlanStep } from './loop.ts';

const base: PlanStep[] = [{ id: 'step-0', title: 'Write the code', status: 'done' }, { id: 'check', title: 'Run it and check the result', status: 'active' }];

test('written files, repairs and checks appear before the closing check line, in the order they happened', () => {
  let plan = noteWritten(base, { 'index.html': '', 'styles.css': '', 'script.js': '' }, false);
  plan = noteRepair(plan, ['The button “Book” does nothing'], 1);
  plan = noteChecked(plan, ['Opened the page', 'Tried 12 controls']);
  assert.deepEqual(plan.map(s => s.title), ['Write the code', 'Wrote 3 files: index.html, styles.css, script.js', 'Fixing: The button “Book” does nothing', 'Opened the page', 'Tried 12 controls', 'Run it and check the result']);
  assert.equal(plan.find(s => s.id.startsWith('note-repair-'))!.status, 'done', 'a repair is settled once the check runs again');
});

test('notes are never given to the model as work to do', () => {
  const plan = noteWritten(base, { 'a.js': '' }, true);
  assert.deepEqual(plan.filter(isModelStep).map(s => s.id), ['step-0']);
});

test('a long list of files is shortened honestly and the builder test file is not counted', () => {
  const files = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map(n => [n + '.js', '']).concat([['xroga.test.js', '']]));
  const note = noteWritten(base, files, false).find(s => s.id === 'note-written')!;
  assert.equal(note.title, 'Wrote 6 files: a.js, b.js, c.js, d.js and 2 more');
});

test('the first step names the request, not a line that fits every build', () => {
  assert.equal(requestTitle('Build a Pomodoro timer', false), 'Build: Build a Pomodoro timer');
  assert.ok(requestTitle('x'.repeat(300), true).length <= 88);
  assert.equal(requestTitle('  ', false), 'Build: what you asked for');
});

test('a page dump is never shown as the reason for a repair', () => {
  assert.equal(noteRepair(base, ['On screen when it failed: h1 “Tip”; input#bill'], 1), base);
  const plan = noteRepair(base, ['On screen when it failed: h1', 'The button “Book” does nothing'], 1);
  assert.equal(plan.find(s => s.id === 'note-repair-1')!.title, 'Fixing: The button “Book” does nothing');
});

test('a Python traceback is named by its error line, not the top of the stack', () => {
  const plan = noteRepair([{ id: 'a', title: 'Build', status: 'done' }], ['Traceback (most recent call last):\n  File "main.py", line 3, in <module>\nKeyError: \'amount\''], 1);
  assert.match(plan.at(-1)!.title, /KeyError/);
  assert.doesNotMatch(plan.at(-1)!.title, /Traceback/);
});

test("the model's own steps replace the one request line, once, and only when it gave at least two", () => {
  const first: PlanStep[] = [{ id: 'step-0', title: 'Build: tip calculator', status: 'active' }, { id: 'check', title: 'Run it and check the result', status: 'pending' }];
  const planned = applyModelPlan(first, ['Bill field and tip slider', 'Total that follows both', 'Bill field and tip slider']);
  assert.deepEqual(planned.map((s) => [s.id, s.title, s.status]), [['step-0', 'Bill field and tip slider', 'active'], ['step-1', 'Total that follows both', 'pending'], ['check', 'Run it and check the result', 'pending']]);
  assert.equal(applyModelPlan(planned, ['Something else', 'Another']), planned);
  assert.equal(applyModelPlan(first, ['Only one']), first);
});
