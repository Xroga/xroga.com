import assert from 'node:assert/strict';
import test from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('an app gets the city and its car with the game parts', () => {
  for (const name of ['cityWorld', 'makeCar']) assert.ok(XROGA_GAME.names.includes(name), name);
  assert.match(XROGA_GAME.body, /function cityWorld\(THREE/);
});
