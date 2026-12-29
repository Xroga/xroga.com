import assert from 'node:assert/strict';
import test from 'node:test';
import { PICTURE_INDEX_NAME } from './videoInspectionSkill.js';
import { makeFilesRule, MEDIA_WISH } from './videoInspectionSkill.js';

test('a page that can make files is told so, whatever the message says, and only then', () => {
  assert.match(makeFilesRule({ language: 'es', files: true }), /\[\[make-files\]\]/);
  assert.match(MEDIA_WISH, /no blockers/);
  for (const reader of [undefined, {}, { files: 'yes' }, 'files']) assert.equal(makeFilesRule(reader), '');
  assert.equal(makeFilesRule({ files: true }, [{ name: PICTURE_INDEX_NAME }]), '');
});
