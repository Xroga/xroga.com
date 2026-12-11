import assert from 'node:assert/strict';
import test from 'node:test';
import { progressNote, stillWorking } from './progressNote';
import { newBuildSession } from './loop';

test('a build says what it has reached, from the session itself', () => {
  const session = newBuildSession('a', 'x');
  assert.equal(progressNote(session), undefined);
  assert.match(progressNote({ ...session, status: 'checking', files: { 'a.js': '1\n2\n' } })!, /Wrote 1 file, 2 lines/);
  assert.match(progressNote({ ...session, status: 'repairing', check: { failures: ['boom'], checked: [], unchecked: [] } })!, /1 problem\. Fixing: boom/);
  assert.equal(stillWorking({ ...session, status: 'writing' }, 2), 'Still writing the files, 2 minutes so far.');
  assert.equal(stillWorking({ ...session, status: 'done' }, 2), undefined);
});
