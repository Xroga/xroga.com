import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('games can check a model built from parts for pieces that touch nothing', () => {
  assert.ok(XROGA_GAME.names.includes('checkParts'));
});
