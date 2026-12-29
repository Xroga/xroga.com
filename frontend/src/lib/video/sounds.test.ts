import assert from 'node:assert/strict';
import test from 'node:test';
import { hertzOf, loudnessMeter, madeSound, ONCE, played, readNotes, readScore, soundChanges, SOUNDS, type Score, type SoundLook } from './sounds';

const RATE = 48_000;
const plain: SoundLook = { compress: false, gate: false, ess: false, clicks: false, mono: false, around: false, pan: 0, wide: 0, chorus: false, flanger: false, tremolo: false, vibrato: false };
const tone = (hertz: number, size: number, seconds: number) => Float32Array.from({ length: RATE * seconds }, (_unused, i) => size * Math.sin(2 * Math.PI * hertz * i / RATE));
const peak = (list: Float32Array) => list.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
const power = (list: Float32Array) => Math.sqrt(list.reduce((sum, value) => sum + value * value, 0) / list.length);

test('loudness is measured as the standard says', () => {
  const meter = loudnessMeter(), one = tone(997, 10 ** (-23 / 20), 5);
  meter.push([one, one]);
  assert.ok(Math.abs(meter.end().lufs + 23) < 0.1, String(meter.end().lufs));
  const silent = loudnessMeter(); silent.push([new Float32Array(RATE), new Float32Array(RATE)]);
  assert.equal(silent.end().lufs, -Infinity);
});

test('every sound can be heard, does not crackle at full scale and is the same twice', () => {
  for (const kind of SOUNDS) {
    const seconds = Math.min(ONCE[kind] ?? 3, 3), count = Math.round(seconds * RATE), [left] = madeSound(kind, RATE, seconds)(0, count);
    assert.ok(peak(left!) > 0.02 && peak(left!) < 1.3, `${kind} peaks at ${peak(left!)}`);
    assert.ok(left!.every(Number.isFinite), kind);
    const again = madeSound(kind, RATE, seconds), cut = count >> 1, second = (again(0, cut), again(cut / RATE, count - cut)[0]!);
    assert.ok(Math.abs(second[500]! - left![cut + 500]!) < 1e-6, `${kind} differs when read in pieces`);
  }
});

test('notes are read as written and refused with the reason', () => {
  assert.ok(Math.abs(hertzOf('A4')! - 440) < 1e-9 && Math.abs(hertzOf('Bb3')! - 233.08) < 0.01);
  const read = readNotes('C4 E4:2 [C4 E4 G4]:4 r | A3:1/2!*2', 0.5);
  assert.ok(typeof read !== 'string' && read.beats === 9 && read.notes.length === 7, JSON.stringify(read));
  assert.match(String(readNotes('H4', 1)), /not a note/);
  assert.match(String(readScore({ tempo: 90, tracks: [{ play: 'kazoo', notes: 'C4' }] })), /play:/);
  assert.match(String(readScore({ tempo: 90 })), /no notes/);
});

test('a tune sounds the pitch that was written, for as long as it was written, in one piece or many', () => {
  const score = readScore({ tempo: 60, room: false, tracks: [{ play: 'flute', notes: 'A4:4' }, { play: 'bass', notes: 'A2:1' }], drums: { kick: 'x...' }, repeat: 2 }) as Score;
  assert.equal(score.seconds, 9.5);
  assert.equal(score.tracks[1]!.notes.length, 8);
  assert.equal(score.hits.length, 8);
  const whole = played(score, RATE)(0, RATE * 4), parts = played(score, RATE), joined = [0, 1, 2, 3].map(at => parts(at, RATE)[0]!);
  assert.ok(peak(whole[0]!) > 0.05 && peak(whole[0]!) < 1);
  for (const at of [100, 48_100, 96_000, 150_001]) assert.ok(Math.abs(joined[Math.floor(at / RATE)]![at % RATE]! - whole[0]![at]!) < 0.004, String(at));
  const alone = readScore({ tempo: 60, room: false, tracks: [{ play: 'marimba', notes: 'A4:1' }] }) as Score, [sound] = played(alone, RATE)(0, RATE);
  let crossings = 0;
  for (let i = 1; i < 9600; i += 1) if (sound![i - 1]! < 0 && sound![i]! >= 0) crossings += 1;
  assert.ok(crossings >= 86, String(crossings));
});

test('effects do what their names say and leave the length alone', () => {
  const run = (look: Partial<SoundLook>, left: Float32Array, right = left) => { const block = [Float32Array.from(left), Float32Array.from(right)]; for (const change of soundChanges({ ...plain, ...look }, RATE)) change(block); return block; };
  const one = tone(440, 0.5, 1);
  assert.deepEqual(run({}, one)[0], one);
  assert.ok(power(run({ pan: 1 }, one)[0]!) < 1e-6 && power(run({ pan: 1 }, one)[1]!) > 0.3);
  assert.deepEqual(...(run({ mono: true }, one, tone(700, 0.3, 1)) as [Float32Array, Float32Array]));
  assert.ok(power(run({ highest: 200 }, tone(4000, 0.5, 1))[0]!) < 0.01);
  assert.ok(power(run({ gate: true }, tone(440, 0.004, 1))[0]!) < 0.0005);
  const loud = tone(440, 0.8, 1), quiet = tone(440, 0.08, 1);
  assert.ok(power(run({ compress: true }, loud)[0]!) / power(run({ compress: true }, quiet)[0]!) < 6, 'loud and quiet come closer');
  const impulse = new Float32Array(RATE * 2); impulse[10] = 1;
  assert.ok(power(run({ room: 'hall' }, impulse)[0]!.subarray(RATE / 2, RATE)) > 1e-5, 'a hall still sounds half a second later');
  assert.ok(peak(run({ room: 'cathedral' }, one)[0]!) < 3);
  const broken = Float32Array.from(one); broken[20_000] = 1; broken[30_000] = -1;
  assert.ok(Math.abs(run({ clicks: true }, broken)[0]![20_000]! - one[20_000]!) < 0.1);
  for (const look of [{ chorus: true }, { flanger: true }, { vibrato: true }, { tremolo: true }, { around: true }, { wide: 1 }, { ess: true }] as Array<Partial<SoundLook>>) { const out = run(look, one, tone(441, 0.5, 1)); assert.ok(out[0]!.length === one.length && out[0]!.every(Number.isFinite) && peak(out[0]!) < 2, JSON.stringify(look)); }
});
