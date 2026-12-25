import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveLabel } from './activityTimeline';

test('the live status line shows a link as its words, never as markup', () => {
  const row = { label: 'Review GitHub publication: [Review action](/dashboard/actions/confirm/abc). No commit has been written.' } as Parameters<typeof liveLabel>[0];
  assert.equal(liveLabel(row, 2), 'Review GitHub publication: Review action. No commit has been written. +2 more');
});
