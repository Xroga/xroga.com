import assert from 'node:assert/strict';
import test from 'node:test';
import { appeal, growFor, lookedUp, moodOf, straightened, touchedUp, viewInto, withoutBars, type Extras } from './extras';
import type { Rgba } from './pixels';

const picture = (width: number, height: number, at: (x: number, y: number) => [number, number, number]): Rgba => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([...at(x, y), 255], (y * width + x) * 4);
  return { width, height, data };
};
const none: Extras = { grain: 0, glitch: 0, pixelate: 0, posterize: 0, hue: 0 };
const point = (image: Rgba, x: number, y: number) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];

test('only one colour stays', () => {
  const image = picture(3, 1, x => x === 0 ? [220, 30, 30] : x === 1 ? [30, 200, 40] : [40, 60, 220]);
  touchedUp(image, { ...none, only: [255, 0, 0] }, 0);
  assert.deepEqual(point(image, 0, 0), [220, 30, 30]);
  for (const x of [1, 2]) { const [r, g, b] = point(image, x, 0); assert.ok(Math.abs(r! - g!) < 2 && Math.abs(g! - b!) < 2); }
});

test('a picture takes over the colours of another', () => {
  const blue = picture(20, 20, x => [40 + x, 60 + x, 160 + x]), warm = picture(20, 20, x => [200 + x, 140 + x, 60 + x]), to = moodOf([warm]);
  touchedUp(blue, { ...none, like: 'P1' }, 0, { from: moodOf([blue]), to });
  moodOf([blue]).mean.forEach((value, c) => assert.ok(Math.abs(value - to.mean[c]!) < 6, `${c}: ${value} ${to.mean[c]}`));
});

test('few colours, grain and glitch change the points and keep the size', () => {
  const make = () => picture(64, 48, (x, y) => [x * 4, y * 5, 120]);
  const few = make(); touchedUp(few, { ...none, posterize: 1 }, 0);
  assert.ok(new Set([...few.data].filter((_value, i) => i % 4 === 0)).size <= 3);
  for (const more of [{ grain: 1 }, { glitch: 1 }]) { const one = make(), two = make(); touchedUp(one, { ...none, ...more }, 3); touchedUp(two, { ...none, ...more }, 3); assert.deepEqual(one.data, two.data); assert.notDeepEqual(one.data, make().data); }
});

test('the bars of a film are found, a dark scene is not taken for one', () => {
  const film = (dark: boolean) => picture(160, 90, (_x, y) => y < 12 || y >= 78 || dark ? [2, 2, 2] : [120, 100, 90]);
  const [x, y, w, h] = withoutBars([film(true), film(false)])!;
  assert.ok(x === 0 && w === 1 && Math.abs(y - 13 / 90) < 0.01 && Math.abs(h - 64 / 90) < 0.01, JSON.stringify([x, y, w, h]));
  assert.equal(withoutBars([film(true)]), undefined);
  assert.equal(withoutBars([picture(40, 40, () => [90, 90, 90])]), undefined);
});

test('a camera inside a 360° picture sees what lies in its direction', () => {
  // Every quarter of the round has its own colour; up is white and down is black.
  const round = picture(400, 200, (x, y) => y < 40 ? [255, 255, 255] : y >= 160 ? [0, 0, 0] : [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0]][Math.floor(((x + 50) % 400) / 100)] as [number, number, number]);
  const look = (yaw: number, pitch: number) => { const data = lookedUp(round, viewInto(round, { width: 60, height: 40 }, { yaw, pitch, zoom: 2 }), true); return point({ width: 60, height: 40, data }, 30, 20); };
  assert.deepEqual(look(0, 0), [0, 0, 255]); assert.deepEqual(look(90, 0), [255, 255, 0]); assert.deepEqual(look(-90, 0), [0, 255, 0]); assert.deepEqual(look(180, 0), [255, 0, 0]);
  assert.deepEqual(look(0, 85), [255, 255, 255]); assert.deepEqual(look(0, -85), [0, 0, 0]);
});

test('a lens correction keeps the middle and moves the edges', () => {
  const size = { width: 101, height: 61 }, map = straightened(size, 0.6), middle = 30 * 101 + 50;
  assert.ok(Math.abs(map.x[middle]! - 50) < 0.6 && Math.abs(map.y[middle]! - 30) < 0.6);
  assert.ok(map.x[30 * 101]! > 0.5, 'the edge is read further in');
  assert.ok(growFor(0, size) === 1 && growFor(10, size) > 1.2);
});

test('a sharp, bright picture makes a better still than a black or blurred one', () => {
  const sharp = picture(60, 40, (x, y) => (x + y) % 6 < 3 ? [200, 120, 60] : [60, 110, 170]), dark = picture(60, 40, () => [3, 3, 3]), flat = picture(60, 40, x => [110 + x / 3, 112, 108]);
  assert.ok(appeal(sharp) > appeal(flat) && appeal(flat) > appeal(dark));
});
