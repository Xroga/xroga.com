import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beatsOf, onBeats } from './beats';
import { focusDepth, readLens, throughLens } from './lens';

/** Stripes everywhere; the middle square is near, the rest far. */
function scene() {
  const width = 80, height = 60, data = new Uint8ClampedArray(width * height * 4), map = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const near = x >= 30 && x < 50 && y >= 20 && y < 45, v = near ? (x % 2 ? 255 : 200) : (x % 2 ? 90 : 0);
    data.set([v, v, v, 255], (y * width + x) * 4);
    map[y * width + x] = near ? 230 : 40;
  }
  return { width, height, data, map };
}

test('what is at the focus stays sharp, the rest softens without a glow around it', () => {
  const picture = scene(), before = picture.data.slice();
  assert.equal(focusDepth(picture.map, 80, 60), 230);
  throughLens(picture, picture.map, { strength: 1 });
  const at = (x: number, y: number) => picture.data[(y * 80 + x) * 4]!;
  assert.equal(at(40, 30), before[(30 * 80 + 40) * 4]);
  assert.ok(Math.abs(at(5, 5) - at(6, 5)) < 20, 'far stripes are smoothed');
  assert.ok(at(29, 30) < 90 && at(51, 30) < 90, 'the light of the near square does not spill');
});

test('portrait settings are checked', () => {
  assert.deepEqual(readLens(true), { strength: 0.6 });
  assert.equal(typeof readLens({ focus: [2, 0] }), 'string');
  assert.equal(readLens(undefined), undefined);
});

test('beats of a click track are found, and silence has none', () => {
  const rate = 22050, sound = new Float32Array(rate * 8);
  for (let beat = 0.25; beat < 8; beat += 0.5) for (let i = 0; i < 1500; i += 1) sound[Math.round(beat * rate) + i] = Math.sin(i * 0.3) * Math.exp(-i / 300);
  const beats = beatsOf(sound, rate);
  assert.ok(beats.length >= 14 && beats.length <= 17, String(beats.length));
  for (let i = 1; i < beats.length; i += 1) assert.ok(Math.abs(beats[i]! - beats[i - 1]! - 0.5) < 0.04);
  assert.ok(Math.abs(beats[4]! % 0.5 - 0.25) < 0.05, String(beats[4]));
  assert.deepEqual(beatsOf(new Float32Array(rate * 5), rate), []);
});

test('shots end on beats and are never made longer', () => {
  const cut = onBeats([{ start: 10, end: 12.3, speed: 1 }, { start: 0, end: 4, speed: 2 }, { start: 5, end: 5.2, speed: 1 }], [0, 1, 2, 3, 4, 5]);
  assert.equal(cut[0]!.end, 12);
  assert.equal(cut[1]!.end, 4);
  assert.equal(cut[2]!.end, 5.2);
});
