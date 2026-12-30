import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('games can break a solid into pieces', () => {
  assert.ok(XROGA_GAME.names.includes('breakApart'));
});
