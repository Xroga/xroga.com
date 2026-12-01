import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { awaitingPublication, GITHUB_PENDING } from './awaitingPublication.js';

const ready = { pending: true, buildOk: true, liveVerified: true, blockers: [GITHUB_PENDING] };

test('a live build waiting only for the GitHub approval is finished, not failed', () => {
  assert.equal(awaitingPublication(ready), true);
});

test('anything else that is wrong keeps its honest verdict', () => {
  for (const change of [{ pending: false }, { buildOk: false }, { liveVerified: false }, { blockers: [GITHUB_PENDING, 'Compile failed'] }])
    assert.equal(awaitingPublication({ ...ready, ...change }), false);
  assert.match(readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8'), /const finalBlockers = waitsForApproval \|\| previewReady \? \[\] : foundBlockers;/);
});
