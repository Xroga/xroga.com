import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewMigration } from './review.js';

test('a column dropped without the word COLUMN is destructive; dropping a default is not a dropped column', () => {
  assert.ok(reviewMigration('alter table users drop email;').findings.some((finding) => finding.rule === 'alter-drop'));
  assert.ok(reviewMigration('alter table public."Users" add a int, drop if exists b;').findings.some((finding) => finding.rule === 'alter-drop'));
  assert.ok(!reviewMigration('alter table users alter column a drop default;').findings.some((finding) => finding.rule === 'alter-drop'));
});
