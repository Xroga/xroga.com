import assert from 'node:assert/strict';
import test from 'node:test';
import { engineNote, soundscape } from './sonic.js';

test('the engine note rises with revs, opens with throttle and never falls below idle', () => {
  assert.equal(engineNote('car', 6000, 1).note, 200);
  assert.ok(engineNote('car', 3000, 1).open > engineNote('car', 3000, 0).open);
  assert.equal(engineNote('car', 0, 0).note, engineNote('car', 850, 0).note);
  assert.ok(engineNote('truck', 2000).note !== engineNote('bike', 2000).note);
});

test('with no audio available nothing throws and nothing plays', () => {
  const quiet = soundscape({ make: () => { throw new Error('no audio'); }, target: undefined });
  quiet.start(); quiet.update({ rpm: 3000, speed: 20 }); quiet.impact(12); quiet.step('wood'); quiet.mute(); quiet.dispose();
  assert.equal(quiet.level(), 0);
});
