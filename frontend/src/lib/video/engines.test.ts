import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleaner, composed, ducker, echo, filter, isStereo, middleOnly, noiseOf, robot, Spectral } from './effects';
import { detailed, filled, flattened, inked, keyed, levelsOf, mapped, mapping, pageCorners, stitched, styled, type Corners, type Rgba } from './pixels';
import { calmAt, createShake } from './steady';
import type { Grey } from './track';
import { createWatch, emptyScene, watchFacts, watchTable } from './watch';

const RATE = 48_000;
let seed = 3;
const random = () => { seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff; return seed / 0x7fffffff; };
const tone = (hertz: number, seconds: number, loud = 0.3) => Float32Array.from({ length: seconds * RATE }, (_u, i) => loud * Math.sin(2 * Math.PI * hertz * i / RATE));
const loud = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
const through = (change: Spectral, left: Float32Array, right = left) => {
  const parts: Float32Array[][] = [];
  for (let at = 0; at < left.length; at += 30_001) parts.push(change.push([left.subarray(at, at + 30_001), right.subarray(at, at + 30_001)], at + 30_001 >= left.length));
  return [0, 1].map(c => { const out = new Float32Array(parts.reduce((sum, part) => sum + part[c]!.length, 0)); let at = 0; for (const part of parts) { out.set(part[c]!, at); at += part[c]!.length; } return out; });
};
const paint = (width: number, height: number, colour: (x: number, y: number) => readonly number[]): Rgba => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([...colour(x, y), 255].slice(0, 4), (y * width + x) * 4); return { width, height, data }; };

test('sound taken apart and put together again is the same sound, in length and in every sample', () => {
  const heard = Float32Array.from({ length: 70_123 }, () => random() - 0.5), [out] = through(new Spectral(() => {}), heard);
  assert.equal(out!.length, heard.length);
  assert.ok(heard.every((value, i) => Math.abs(value - out![i]!) < 0.01));
});

test('a steady noise goes and the voice stays', async () => {
  const noise = Float32Array.from({ length: 4 * RATE }, () => (random() - 0.5) * 0.06), voice = tone(300, 4).map((value, i) => i % RATE < RATE / 2 ? value : 0), mixed = voice.map((value, i) => value + noise[i]!);
  const [clean] = through(cleaner(await noiseOf([[mixed, mixed]])), mixed), quiet = (samples: Float32Array) => loud(samples.subarray(2.65 * RATE, 2.95 * RATE)), said = (samples: Float32Array) => loud(samples.subarray(2.1 * RATE, 2.4 * RATE));
  assert.ok(quiet(clean!) < quiet(mixed) / 6, `${quiet(clean!)} of ${quiet(mixed)}`);
  assert.ok(Math.abs(said(clean!) / said(voice) - 1) < 0.08, String(said(clean!) / said(voice)));
});

test('a singer in the middle is told from the band at the sides, and a recording with one channel is not split', () => {
  const singer = tone(700, 1), guitar = tone(1900, 1), left = singer.map((value, i) => value + guitar[i]!), right = singer.map((value, i) => value - guitar[i]! * 0.4);
  const at = (samples: Float32Array, hertz: number) => { let re = 0, im = 0; for (let i = 9600; i < 38_400; i += 1) { re += samples[i]! * Math.cos(2 * Math.PI * hertz * i / RATE); im += samples[i]! * Math.sin(2 * Math.PI * hertz * i / RATE); } return Math.hypot(re, im) / 14_400; };
  const [voice] = through(middleOnly('voice', RATE), left, right), [music] = through(middleOnly('music', RATE), left, right);
  assert.ok(at(voice!, 700) > 0.25 && at(voice!, 1900) < 0.02);
  assert.ok(at(music!, 700) < 0.02 && at(music!, 1900) > 0.25);
  assert.equal(isStereo([singer, singer]), false);
  assert.equal(isStereo([left, right]), true);
  assert.equal(through(robot(), singer)[0]!.length, singer.length);
});

test('filters, echo, ducking and composed music behave and are the same in any block size', () => {
  const low = [tone(100, 1), tone(100, 1)], high = [tone(8000, 1), tone(8000, 1)], cut = filter('high', 1000, RATE), keep = filter('high', 1000, RATE);
  cut(low); keep(high);
  assert.ok(loud(low[0]!) < 0.01 && loud(high[0]!) > 0.2);
  const boost = [tone(60, 1), tone(60, 1)]; filter('bass', 200, RATE, 6)(boost);
  assert.ok(Math.abs(loud(boost[0]!) / loud(tone(60, 1)) - 2) < 0.15);
  const click = [new Float32Array(RATE), new Float32Array(RATE)]; click[0]![0] = 1; echo(RATE)(click);
  assert.ok(Math.abs(click[0]![Math.round(0.28 * RATE)]! - 0.38) < 1e-6);
  const duck = ducker(RATE); let under = 1;
  for (const value of tone(300, 0.5)) under = duck(value);
  assert.ok(under < 0.35);
  for (let i = 0; i < 3 * RATE; i += 1) under = duck(0);
  assert.ok(under > 0.9);
  for (const style of ['calm', 'bright', 'tense', 'beat'] as const) {
    const play = composed(style, RATE), [whole] = play(1, 9600), [second] = play(1.1, 4800);
    assert.ok(whole!.every(value => Math.abs(value) < 0.95) && loud(whole!) > 0.01, style);
    assert.ok(second!.every((value, i) => Math.abs(value - whole![4800 + i]!) < 1e-3), style);
  }
});

const street = (at: (time: number) => Array<[number, number, number, number]>, time: number): Grey => {
  const width = 160, height = 90, data = new Float32Array(width * height).map((_v, i) => 90 + 30 * Math.sin(i % width / 9) + ((i * 7919) % 13));
  for (const [x, y, w, h] of at(time)) for (let v = Math.max(0, Math.round(y)); v < Math.min(height, y + h); v += 1) for (let u = Math.max(0, Math.round(x)); u < Math.min(width, x + w); u += 1) data[v * width + u] = 220;
  return { width, height, data };
};
const watched = (at: (time: number) => Array<[number, number, number, number]>, ask: object, seconds = 10) => {
  const scene = emptyScene(Array.from({ length: 15 }, (_u, i) => street(at, i * seconds / 15))), watch = createWatch(scene, 160, 90, ask);
  for (let time = 0; time < seconds; time += 0.1) watch.see(street(at, time), time);
  return watch.end();
};

test('things that cross a line are counted once each, by direction', () => {
  // Three to the right, one to the left, one that turns back before the line.
  const at = (t: number): Array<[number, number, number, number]> => [...[0, 2.5, 5].map((start): [number, number, number, number] => [(t - start) * 40 - 20, 20, 16, 10]), [170 - (t - 1) * 40, 60, 16, 10], [Math.min(t, 6 - t) * 20 - 10, 40, 10, 8]];
  const ask = { line: [0.5, 0, 0.5, 1] as [number, number, number, number] }, watch = watched(at, ask), facts = watchFacts(watch, ask).join(' ');
  assert.match(facts, /4 crossed the line: (?:3 going right, 1 going left|1 going left, 3 going right)/);
  assert.equal(watchTable(watch).trim().split('\r\n').length, watch.movers.length + 1);
  assert.ok(watch.heat[25 * 160 + 80]! > 0 && watch.heat[85 * 160 + 80] === 0);
});

test('time in an area is measured, and a moving camera is said instead of counted', () => {
  const at = (t: number): Array<[number, number, number, number]> => [[t < 3 ? t * 25 : t < 7 ? 75 : 75 + (t - 7) * 30, 40, 12, 12]], ask = { region: [0.4, 0.3, 0.25, 0.5] as [number, number, number, number] };
  const [one] = watched(at, ask).movers.filter(mover => mover.entered !== undefined);
  assert.ok(one && one.left! - one.entered! > 4 && one.left! - one.entered! < 6.5, JSON.stringify([one?.entered, one?.left]));
  const scene = street(() => [], 0), shaken = createWatch(scene.data, 160, 90, ask);
  for (let i = 1; i < 30; i += 1) shaken.see({ ...scene, data: scene.data.map(() => random() * 255) }, i / 10);
  assert.match(watchFacts(shaken.end(), ask)[0]!, /camera itself moves/);
});

test('shake is measured and taken out, a slow pan stays', () => {
  const look = (x: number, y: number) => 128 + 50 * Math.sin(x / 7) * Math.cos(y / 6) + 40 * Math.sin((x + 2 * y) / 11), shift = (i: number) => [i * 0.6 + 3 * Math.sin(i * 1.9), 2.5 * Math.cos(i * 2.3)] as const;
  const frame = (i: number): Grey => { const [dx, dy] = shift(i), data = new Float32Array(200 * 120); for (let y = 0; y < 120; y += 1) for (let x = 0; x < 200; x += 1) data[y * 200 + x] = look(x - dx, y - dy); return { width: 200, height: 120, data }; };
  const shake = createShake(frame(0), 0);
  for (let i = 1; i < 60; i += 1) shake.next(frame(i), i / 30);
  const after = Array.from({ length: 40 }, (_u, k) => { const i = k + 10, by = calmAt(shake.path, i / 30, 0.08); return shift(i)[0] + by.x * 200; }), jump = (values: number[]) => Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i]! - 0.6)));
  assert.ok(jump(after) < 0.9, String(jump(after)));
  assert.ok(jump(after.map((_v, k) => shift(k + 10)[0])) > 4);
  assert.ok(after.at(-1)! - after[0]! > 18);
});

test('a photographed page is found, straightened and made white', () => {
  const corners: Corners = [[0.2, 0.12], [0.82, 0.2], [0.75, 0.9], [0.12, 0.8]], W = 300, H = 380;
  const m = mapping(corners.map(([x, y]) => [x * (W - 1), y * (H - 1)] as [number, number]), [[0, 0], [1, 0], [1, 1], [0, 1]])!;
  const photo = paint(W, H, (x, y) => { const [u, v] = mapped(m, x, y); if (u < 0 || v < 0 || u > 1 || v > 1) return [60, 50, 45]; const ink = v > 0.45 && v < 0.5 && u > 0.2 && u < 0.8, light = 0.7 + 0.3 * u; return ink ? [40 * light, 40 * light, 50 * light] : [235 * light, 228 * light, 205 * light]; });
  const found = pageCorners(photo)!;
  found.forEach(([x, y], i) => assert.ok(Math.hypot(x - corners[i]![0], y - corners[i]![1]) < 0.03, JSON.stringify(found)));
  const page = flattened(photo, found); inked(page, false);
  const at = (u: number, v: number) => page.data[(Math.round(v * (page.height - 1)) * page.width + Math.round(u * (page.width - 1))) * 4]!;
  assert.ok(at(0.1, 0.2) > 235 && at(0.9, 0.8) > 235 && at(0.5, 0.475) < 90, [at(0.1, 0.2), at(0.9, 0.8), at(0.5, 0.475)].join());
  assert.equal(pageCorners(paint(200, 200, (x, y) => [((x * 31 + y * 17) % 200) + 20, 90, 90])), undefined);
});

test('a page seen at an angle gets back its true proportions', () => {
  // An A4 sheet turned on two axes before a camera.
  const place = ([x, y]: readonly [number, number]): [number, number] => { const a = 0.5, b = 0.45, x1 = x * Math.cos(b), z1 = x * Math.sin(b), y1 = y * Math.cos(a) - z1 * Math.sin(a), z2 = y * Math.sin(a) + z1 * Math.cos(a), depth = 3.4 + z2; return [0.5 + x1 / depth * 1.1, 0.5 + y1 / depth * 1.1]; };
  const seen = ([[-0.7071, -1], [0.7071, -1], [0.7071, 1], [-0.7071, 1]] as const).map(place) as Corners, page = flattened(paint(400, 400, () => [200, 200, 200]), seen);
  assert.ok(Math.abs(page.height / page.width - Math.SQRT2) < 0.02, String(page.height / page.width));
});

test('something taken out is replaced by its surroundings, down to the pattern', () => {
  const wall = (x: number, y: number) => (Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? [200, 180, 150] : [120, 100, 90];
  const image = paint(240, 180, (x, y) => x >= 100 && x < 130 && y >= 70 && y < 100 ? [255, 0, 0] : wall(x, y));
  filled(image, [98 / 240, 68 / 180, 34 / 240, 34 / 180]);
  let wrong = 0, red = 0;
  for (let y = 70; y < 100; y += 1) for (let x = 100; x < 130; x += 1) { const at = (y * 240 + x) * 4; if (image.data[at]! - image.data[at + 1]! > 60) red += 1; if (Math.abs(image.data[at]! - wall(x, y)[0]!) > 45) wrong += 1; }
  assert.equal(red, 0);
  assert.ok(wrong < 900 * 0.2, String(wrong));
  assert.throws(() => filled(paint(50, 50, () => [9, 9, 9]), [0, 0, 1, 1]), /too little/);
});

test('a green background goes, the person stays and loses the green shine', () => {
  const image = paint(3, 1, x => [[0, 200, 60], [200, 150, 120], [70, 175, 85]][x]!);
  keyed(image, [0, 200, 60]);
  assert.deepEqual([image.data[3], image.data[7]], [0, 255]);
  assert.ok(image.data[11]! < 255 && image.data[9]! <= 85);
  assert.deepEqual([...image.data.subarray(4, 7)], [200, 150, 120]);
});

test('drawing styles, levels and detail change what they should', () => {
  const half = () => paint(120, 80, x => x < 60 ? [60, 60, 60] : [190, 190, 190]), at = (image: Rgba, x: number) => image.data[(40 * 120 + x) * 4]!;
  const edges = half(); styled(edges, 'edges');
  assert.ok([57, 58, 59, 60, 61].some(x => at(edges, x) === 255) && at(edges, 20) === 0 && at(edges, 100) === 0);
  const sketch = half(); styled(sketch, 'sketch');
  assert.ok(at(sketch, 100) > 230);
  for (const style of ['cartoon', 'painting', 'normal'] as const) { const one = half(); styled(one, style); assert.ok(one.data.every((value, i) => i % 4 !== 3 || value === 255)); }
  const { brightness, contrast } = levelsOf([half()]), spread = (value: number) => (value / 255 * brightness - 0.5) * contrast + 0.5;
  assert.ok(spread(190) - spread(60) > 0.8);
  const grain = paint(100, 100, () => { const v = 120 + (random() - 0.5) * 40; return [v, v, v]; }), rough = (image: Rgba) => { let sum = 0; for (let i = 0; i < image.data.length; i += 4) sum += Math.abs(image.data[i]! - 120); return sum; }, before = rough(grain);
  detailed(grain, 0, 0.8);
  assert.ok(rough(grain) < before / 2);
});

test('overlapping photos become one picture, and unrelated ones are refused', () => {
  const dots = Array.from({ length: 260 }, () => [random() * 520, random() * 200, 4 + random() * 9, random() * 220] as const);
  const scene = (x: number, y: number) => { let value = 120 + 20 * Math.sin(x / 40); for (const [dx, dy, r, v] of dots) if (Math.abs(x - dx) < r && Math.abs(y - dy) < r * 0.8) value = v; return [value, value * 0.9, value * 0.8]; };
  const wide = stitched([paint(260, 200, (x, y) => scene(x, y)), paint(260, 200, (x, y) => scene(x + 130, y + 4)), paint(260, 200, (x, y) => scene(x + 255, y))]);
  assert.ok(Math.abs(wide.width - 515) < 16, String(wide.width));
  assert.throws(() => stitched([paint(200, 150, (x, y) => scene(x, y)), paint(200, 150, () => [100, 100, 100])]), /do not clearly show/);
});
