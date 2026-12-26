import assert from 'node:assert/strict';
import test from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('an app gets the city, its car, the characters and the creatures with the game parts', () => {
  for (const name of ['cityWorld', 'makeCar', 'animeCharacter', 'creature']) assert.ok(XROGA_GAME.names.includes(name), name);
  assert.match(XROGA_GAME.body, /function cityWorld\(THREE/);
});
