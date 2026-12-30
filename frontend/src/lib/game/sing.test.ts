import assert from 'node:assert/strict';
import test from 'node:test';
import { retune, sing } from './sing.js';

const RATE = 24000;
/* A buzz with harmonics, as a voice is. */
const voice = (hz: number, seconds: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => [1, 2, 3].reduce((sum, k) => sum + Math.sin((i / RATE) * hz * k * Math.PI * 2) / k, 0) * 0.3);
/* How often the wave goes up through zero, taken from the middle of the sound. */
const pitch = (samples: Float32Array) => {
  const from = Math.round(samples.length * 0.2), to = Math.round(samples.length * 0.8);
  let best = 0, score = -Infinity;
  for (let lag = 50; lag < 350; lag += 1) { let sum = 0; for (let i = from; i < to - lag; i += 1) sum += samples[i] * samples[i + lag]; if (sum > score * 1.02) { score = sum; best = lag; } }
  return RATE / best;
};

test('a voice is moved to the note and held for its length', () => {
  for (const [from, to] of [[120, 220], [200, 131], [150, 330]]) {
    const out = retune(voice(from, 0.4), RATE, to, 0.9, { vibrato: 0 });
    assert.equal(out.length, Math.round(0.9 * RATE));
    assert.ok(Math.abs(pitch(out) - to) / to < 0.04, `${from} to ${to} gave ${pitch(out)}`);
  }
  assert.ok(retune(new Float32Array(100), RATE, 220, 0.2).every((v) => v === 0));
});

test('a song places each word on its note, with rests left silent', async () => {
  const engine = { generate: async () => ({ audio: voice(160, 0.3), sampling_rate: RATE }) };
  const song = await sing({ words: 'rise up now', notes: 'C4 - E4 G4:2' }, { bpm: 120, engine });
  assert.equal(song.seconds, 2.5);
  assert.deepEqual(song.words.map((w) => [w.text, w.at]), [['rise', 0], ['up', 1], ['now', 1.5]]);
  assert.ok(song.samples.slice(RATE * 0.6, RATE * 0.9).every((v) => v === 0));
  await assert.rejects(sing({ words: 'no', notes: 'H9' }, { engine }), /Not a note/);
});
