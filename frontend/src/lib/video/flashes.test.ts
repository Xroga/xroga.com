import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brightnessOf, easing, holdBack } from './flashes';

test('a flash is held back to the allowed pace and a slow change is left alone', () => {
  const dark = new Array(24).fill(0), bright = new Array(24).fill(1);
  assert.equal(holdBack(dark, dark.map(() => 0.01), 0.02), 0);
  const back = holdBack(dark, bright, 0.02);
  assert.ok(Math.abs((1 - back) - 0.02) < 1e-9);
  // One flashing corner is enough.
  assert.ok(holdBack(dark, dark.map((v, i) => (i ? v : 1)), 0.02) > 0.9);
});

test('brightness is read part by part', () => {
  const w = 12, h = 8, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) data.fill(255, (y * w + x) * 4, (y * w + x) * 4 + 4);
  const parts = brightnessOf(data, w, h);
  assert.equal(parts.length, 24);
  assert.ok(Math.abs(parts[0]! - 1) < 1e-9);
  assert.equal(parts[23], 0);
});

test('one cut stays sharp and a strobe is held', () => {
  const dark = new Array(24).fill(0), bright = new Array(24).fill(1), one = easing(30);
  for (let i = 0; i < 30; i++) assert.equal(one(i < 15 ? dark : bright), 0);
  const strobe = easing(30), held = Array.from({ length: 30 }, (_unused, i) => strobe(i % 2 ? bright : dark));
  assert.ok(held.slice(2).every((back, i) => (i % 2 ? back < 0.1 : back > 0.9)));
});
