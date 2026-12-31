import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('games can sculpt their own skinned creatures', () => {
  assert.ok(XROGA_GAME.names.includes('clayModel'));
});
