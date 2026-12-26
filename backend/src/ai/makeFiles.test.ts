import assert from 'node:assert/strict';
import test from 'node:test';
import { PICTURE_INDEX_NAME } from './videoInspectionSkill.js';
import { makeFilesPlanning, makeFilesRule } from './videoInspectionSkill.js';

test('a page that can make files is told so, whatever the message says, and only then', () => {
  assert.match(makeFilesRule({ language: 'es', files: true }), /\[\[make-files\]\]/);
  assert.match(makeFilesPlanning({ files: true }), /no blockers/);
  for (const reader of [undefined, {}, { files: 'yes' }, 'files']) assert.equal(makeFilesRule(reader) + makeFilesPlanning(reader), '');
  assert.equal(makeFilesRule({ files: true }, [{ name: PICTURE_INDEX_NAME }]), '');
});
