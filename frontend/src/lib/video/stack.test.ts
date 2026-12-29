import assert from 'node:assert/strict';
import test from 'node:test';
import type { Rgba } from './pixels';
import { countReps, type Moment } from './reps';
import { stacked, together } from './stack';
import { fewWords } from './cues';

const paint = (width: number, height: number, at: (x: number, y: number) => number): Rgba => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([at(x, y), at(x, y), at(x, y), 255], (y * width + x) * 4); return { width, height, data }; };
const grey = (one: Rgba, x: number, y: number) => one.data[(y * one.width + x) * 4]!;
const spread = (one: Rgba, x0: number, x1: number) => { const values: number[] = []; for (let y = 20; y < 100; y += 1) for (let x = x0; x < x1; x += 1) values.push(grey(one, x, y)); const mean = values.reduce((a, b) => a + b, 0) / values.length; return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length); };
const check = (x: number, y: number) => ((x >> 3) + (y >> 3)) % 2;

test('a dark and a bright photo together show both sides', () => {
  const light = (x: number, y: number) => (x < 80 ? 20 : 600) * (check(x, y) ? 1.3 : 0.8), dark = paint(160, 120, (x, y) => light(x, y) * 0.25), bright = paint(160, 120, (x, y) => light(x, y) * 5), out = stacked([dark, bright], 'light');
  assert.ok(spread(dark, 8, 60) < 4 && spread(bright, 100, 150) < 2, 'each alone misses one side');
  assert.ok(spread(out, 8, 60) > 10 && spread(out, 100, 150) > 10, `${spread(out, 8, 60)} ${spread(out, 100, 150)}`);
});
test('sharpness is taken from whichever photo has it', () => {
  const sharp = (x: number, y: number) => check(x, y) ? 200 : 60, near = paint(160, 120, (x, y) => x < 80 ? sharp(x, y) : 130), far = paint(160, 120, (x, y) => x < 80 ? 130 : sharp(x, y)), out = stacked([near, far], 'focus');
  assert.ok(spread(out, 8, 60) > 55 && spread(out, 100, 150) > 55);
});
test('who walks through is left out, and noise is averaged', () => {
  const walk = [10, 60, 110].map(from => paint(160, 120, (x, y) => x >= from && x < from + 30 && y > 40 ? 0 : 150)), out = stacked(walk, 'empty');
  assert.ok([20, 75, 125].every(x => grey(out, x, 80) === 150));
  let seed = 5; const random = () => (seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) / 0x7fffffff, noisy = Array.from({ length: 8 }, () => paint(160, 120, () => 120 + (random() - 0.5) * 60));
  assert.ok(spread(stacked(noisy, 'calm'), 10, 150) < spread(noisy[0]!, 10, 150) / 2.3);
});
test('a photo of something else is named, a moved one is laid right', () => {
  const scene = (x: number, y: number) => 128 + 60 * Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2) + 50 * Math.sin(y * 0.17 + x * 0.05), a = paint(300, 220, scene), b = paint(300, 220, (x, y) => scene(x + 6, y - 4)), { laid, loose } = together([a, b]);
  assert.equal(loose, 0);
  let off = 0; for (let y = 40; y < 180; y += 5) for (let x = 40; x < 260; x += 5) off = Math.max(off, Math.abs(grey(laid[1]!, x, y) - grey(a, x, y)));
  assert.ok(off < 14, String(off));
  assert.throws(() => together([a, paint(100, 80, () => 90)]), /photo 2 does not show/);
});

test('repetitions are counted by the joint that really moves', () => {
  const person = (time: number, knee: number, sure = 0.9): Moment => { const bend = knee * Math.PI / 180, j = (name: string, x: number, y: number) => ({ name, x, y, sure }); return { time, joints: ['left', 'right'].flatMap(side => [j(`${side} shoulder`, 0.5, 0.1), j(`${side} elbow`, 0.5, 0.25), j(`${side} wrist`, 0.5, 0.4), j(`${side} hip`, 0.5, 0.4), j(`${side} knee`, 0.5, 0.6), j(`${side} ankle`, 0.5 + 0.2 * Math.sin(bend), 0.6 - 0.2 * Math.cos(bend))]) }; };
  const film = Array.from({ length: 72 }, (_unused, i) => person(i / 4, 130 + 45 * Math.cos(i / 4 * 2 * Math.PI / 2.5))), found = countReps(film, 1)!;
  assert.deepEqual([found.joint.split(' ')[1], found.count], ['knee', 7], JSON.stringify(found.times));
  assert.equal(countReps(film.map(({ time }) => person(time, 170 + (time % 1) * 5)), 1), undefined, 'standing still is no exercise');
  assert.equal(countReps(film.map(({ time }) => person(time, 90, 0.1)), 1), undefined);
});
test('captions show a few words at a time, in any script, and keep their time', () => {
  const parts = fewWords([{ start: 2, end: 6, text: 'One two three, four five six seven!' }], 3);
  assert.deepEqual(parts.map(part => part.text), ['One two three,', 'four five six', 'seven!']);
  assert.ok(parts[0]!.start === 2 && Math.abs(parts[2]!.end - 6) < 1e-6 && parts.every((part, i) => !i || part.start === parts[i - 1]!.end));
  assert.equal(fewWords([{ start: 0, end: 3, text: 'आज का दिन बहुत अच्छा है' }], 2).length, 3);
});
