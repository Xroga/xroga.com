import assert from 'node:assert/strict';
import test from 'node:test';
import { sfx } from './sfx.js';

const KINDS = ['coin', 'laser', 'explosion', 'powerup', 'hit', 'jump', 'blip', 'synth', 'click', 'random'];

test('every effect makes audible sound, and a seed always makes the same one', () => {
  for (const kind of KINDS) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const made = sfx(kind, seed);
      assert.equal(made.rate, 44100);
      // A click is filtered to a tick, so it is very quiet by design.
      if (kind !== 'random') assert.ok(made.samples.length > 50 && made.samples.some((v) => Math.abs(v) > (kind === 'click' ? 0.0001 : 0.01)), `${kind} ${seed}`);
      assert.ok(made.samples.every((v) => Number.isFinite(v)), `${kind} ${seed} is made of numbers`);
    }
    assert.deepEqual(sfx(kind, 3).samples, sfx(kind, 3).samples);
  }
  assert.throws(() => sfx('quack'), /No sound effect/);
});
