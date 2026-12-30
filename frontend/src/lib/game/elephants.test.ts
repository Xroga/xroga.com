import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('games can sculpt mammoths, elephants and rhinos', () => {
  for (const kind of ['mammoth', 'elephant', 'rhino']) assert.ok(XROGA_GAME.body.includes('BEAST_KINDS.' + kind), kind);
});

test('a game that defines its own elephant still gets its own', async () => {
  const beasts = await import('./beasts.js');
  const own = beasts.defineBeast('rhino', { like: 'bear' });
  assert.equal(beasts.beastPlan(own, 1).kind, 'bear');
});
