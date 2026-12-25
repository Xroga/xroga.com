import assert from 'node:assert/strict';
import { test } from 'node:test';
import { switchMerge } from './gitSync';

test('switching branch brings that branch and only your own edits', () => {
  const got = switchMerge({ a: '1', gone: 'x', b: '1' }, { a: 'mine', gone: 'x', b: '1' }, { a: '2', b: '3', fresh: 'n' });
  assert.deepEqual(got.files, { a: 'mine', b: '3', fresh: 'n' });
  assert.deepEqual(got.conflicts, ['a']);
});
