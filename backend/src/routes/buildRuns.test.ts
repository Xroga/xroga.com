import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRunRow, buildRunSchema } from './buildRuns.js';

const valid = { buildId: 'b3f1c2d4-1111-2222-3333-444455556666', status: 'writing', request: 'Build a tip calculator', events: [{ at: 1, status: 'planning', repairs: 0, files: [] }] };

test('a build record takes its owner from the caller and keeps only labels, never file contents', () => {
  const input = buildRunSchema.parse({ ...valid, request: 'x'.repeat(5_000) });
  const row = buildRunRow('user-1', input);
  assert.equal(row.user_id, 'user-1');
  assert.equal(row.request.length, 2_000);
  assert.equal(row.build_id, valid.buildId);
});

test('a body cannot name its owner, carry files, or use an unknown status', () => {
  assert.equal(buildRunSchema.safeParse({ ...valid, user_id: 'someone-else' }).success, false);
  assert.equal(buildRunSchema.safeParse({ ...valid, files: { 'index.html': '<html>' } }).success, false);
  assert.equal(buildRunSchema.safeParse({ ...valid, status: 'hacked' }).success, false);
  assert.equal(buildRunSchema.safeParse({ ...valid, buildId: 'a b' }).success, false);
  assert.equal(buildRunSchema.safeParse({ ...valid, events: [{ at: 1, status: 'writing', repairs: 0, files: [{ path: 'a.js', size: 3, text: 'secret' }] }] }).success, false);
});
