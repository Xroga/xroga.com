import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BuildSession } from './loop';
import { buildOutcome } from './summary';

const session = (over: Partial<BuildSession>): BuildSession =>
  ({ id: 'b', request: 'a game', status: 'done', plan: [], files: {}, repairs: 0, seen: [], ...over });

test('the next message is told what still fails and what was already tried', () => {
  const said = buildOutcome(session({ repairs: 2, check: { failures: ['The jump key does nothing'], checked: [], unchecked: [] } }));
  assert.match(said, /finished with problems/);
  assert.match(said, /Still failing: The jump key does nothing/);
  assert.match(said, /Repair rounds already made: 2/);
});

test('a stopped or waiting build says so and what is left', () => {
  assert.match(buildOutcome(session({ status: 'cancelled', plan: [{ id: 'a', title: 'Add the map', status: 'pending' }] })), /stopped before it was finished.*Not done yet: Add the map/);
  assert.match(buildOutcome(session({ status: 'needs_reader', question: 'Which colour?' })), /waiting for the person: Which colour\?/);
  assert.match(buildOutcome(session({})), /passed the checks/);
});
