import assert from 'node:assert/strict';
import test from 'node:test';
import { noteHunt } from './planNotes';

test('the person is told while something not built in is being found, and once it has been', () => {
  const active = noteHunt([{ id: 'step-0', title: 'Write the site', status: 'active' }], 'active');
  assert.match(active.map((step) => step.title).join('\n'), /finding open-source projects/);
  const done = noteHunt(active, 'done');
  assert.equal(done.length, active.length);
  assert.ok(done.some((step) => /finding open-source projects/.test(step.title) && step.status === 'done'));
});
