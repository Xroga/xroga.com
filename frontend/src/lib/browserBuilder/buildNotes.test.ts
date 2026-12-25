import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNoteFor, registerBuildNote } from './buildNotes';

test('a build note is remembered by build id and carries words only', () => {
  assert.equal(buildNoteFor('x'), undefined);
  registerBuildNote('x', '**Built 3 files** for your request.');
  registerBuildNote('', 'ignored');
  assert.equal(buildNoteFor('x'), '**Built 3 files** for your request.');
  assert.equal(buildNoteFor(''), undefined);
});
