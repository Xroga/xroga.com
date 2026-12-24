import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_MOTION } from './helpersMotion';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (around: Record<string, unknown> = {}): any => new Function(...Object.keys(around), `${XROGA_MOTION.body};return { ${XROGA_MOTION.names.join(', ')} };`)(...Object.values(around));
/** A screen that draws a frame every 16 ms without waiting for one. */
const screen = () => { let now = 0; return { requestAnimationFrame: (run: (at: number) => void) => setTimeout(() => run((now += 16)), 0) }; };

test('stops, curves, repeats and colours land exactly where they should', () => {
  const { timeline, mix, easing } = load(), it = { x: 0, y: 0, ink: '#ff0000', look: 'blur(0px)', on: 'off' };
  const line = timeline([
    { target: it, to: { x: [10, { value: 0, at: 0.75, ease: 'hold' }, 4] }, for: 4, ease: 'linear' },
    { target: it, to: { y: 1 }, for: 1, repeat: 2, yoyo: true, repeatDelay: 0.5, ease: 'linear' },
    { target: it, to: { ink: '#00ff00', look: 'blur(8px)', on: 'on' }, for: 2, ease: 'linear' }]);
  const at = (second: number) => { line.seek(second); return { ...it }; };
  assert.equal(line.duration, 4);
  assert.deepEqual([at(4 / 6).x, at(4 / 3).x, at(2.9).x, at(3).x, at(3.5).x, at(4).x].map((v) => +v.toFixed(3)), [5, 10, 10, 0, 2, 4]);
  assert.deepEqual([at(0.5).y, at(1.25).y, at(2).y, at(3.5).y, at(4).y], [0.5, 1, 0.5, 0.5, 1]);
  assert.deepEqual([at(1).ink, at(1).look, at(1).on, at(2).on, at(2).ink], ['rgba(180, 180, 0, 1)', 'blur(4px)', 'off', 'on', '#00ff00']);
  assert.equal(mix('transparent', '#0000ff', 0.5), 'rgba(0, 0, 255, 0.5)');
  assert.ok(Math.abs(easing([0.42, 0, 0.58, 1])(0.5) - 0.5) < 1e-4 && easing('steps(4)')(0.6) === 0.5);
});

test('places by label and by the move before, and timelines inside timelines', () => {
  const { timeline } = load(), a = { x: 0 }, b = { x: 0 }, c = { x: 0 };
  const inner = timeline([{ target: c, to: { x: 1 }, for: 2, ease: 'linear' }]);
  const line = timeline([{ target: a, to: { x: 1 }, for: 1, label: 'intro' }, { target: b, at: '+0.5', to: { x: 1 }, for: 1, label: 'next' }, { at: 'next+1', line: inner, rate: 2 }, { target: a, at: '<', to: { x: 5 }, for: 0.5 }]);
  assert.deepEqual([line.labels, line.duration], [{ intro: 0, next: 1.5 }, 3.5]);
  line.seek('next+1.5');
  assert.deepEqual([c.x, a.x], [0.5, 5]);
  assert.throws(() => timeline([{ target: a, at: 'nowhere', to: { x: 1 } }]), /no label nowhere/);
});

test('things wait their turn from the middle, the edges, over a grid, or by the same chance every time', () => {
  const { timeline, chance, wiggle } = load(), starts = (stagger: unknown, n = 5) => { const list = Array.from({ length: n }, () => ({ x: 0 })), line = timeline([{ target: list, to: { x: 1 }, for: 0, stagger }]); return list.map((one) => { for (let t = 0; t <= 8; t += 1) { line.seek(t); if (one.x) return t; } return -1; }); };
  assert.deepEqual(starts(1), [0, 1, 2, 3, 4]);
  assert.deepEqual(starts({ each: 1, from: 'center' }), [2, 1, 0, 1, 2]);
  assert.deepEqual(starts({ each: 1, from: 'edges' }), [0, 1, 2, 1, 0]);
  assert.deepEqual(starts({ each: 1, from: 'end' }), [4, 3, 2, 1, 0]);
  assert.deepEqual(starts({ each: 1, grid: [2, 2] }, 4), [0, 1, 1, 2]);
  assert.deepEqual([...starts({ each: 1, from: 'random', seed: 3 })].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual(starts({ each: 1, from: 'random', seed: 3 }), starts({ each: 1, from: 'random', seed: 3 }));
  assert.equal(chance(5)(), chance(5)());
  assert.ok(wiggle(1, 3, 10)(0.4) === wiggle(1, 3, 10)(0.4) && Math.abs(wiggle(1, 3, 10)(9.7)) <= 10);
});

test('playing backwards, to a point and there and back; what lies on the way is done once each way', async () => {
  const { timeline } = load(screen()), it = { x: 0 }, heard: string[] = [];
  const line = timeline([{ target: it, to: { x: 1 }, for: 0.2, ease: 'linear' }, { at: 0, call: (on: boolean) => heard.push(`start ${on}`) }, { at: 0.1, call: (on: boolean) => heard.push(`half ${on}`) }]);
  await line.play();
  assert.deepEqual([it.x, heard], [1, ['start true', 'half true']]);
  await line.reverse(2);
  assert.deepEqual([it.x, heard.slice(2)], [0, ['half false']]);
  await line.play({ to: 0.1 });
  assert.equal(it.x, 0.5);
  await line.play({ from: 0, repeat: 1, yoyo: true });
  assert.equal(it.x, 0);
});

test('a timeline keeps to the clock of a sound', async () => {
  const heard: Record<string, () => void> = {}, sound = { currentTime: 0, paused: true, ended: false, addEventListener: (name: string, run: () => void) => { heard[name] = run; }, removeEventListener() {} }, it = { x: 0 };
  const { timeline } = load(screen()), line = timeline([{ target: it, to: { x: 10 }, for: 10, ease: 'linear' }]);
  line.follow(sound);
  sound.currentTime = 4; heard.seeked!();
  assert.equal(it.x, 4);
  sound.paused = false; sound.currentTime = 6; heard.play!();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(it.x, 6);
  sound.paused = true;
});

test('small helpers', () => {
  const { mapRange, wrap, snapTo } = load();
  assert.deepEqual([mapRange(250, 0, 500, 1, 0), mapRange(900, 0, 500, 1, 0), wrap(-1, 0, 5), wrap(12, 0, 5), snapTo(13, 5), snapTo(0.4, [0, 0.5, 1])], [0.5, 0, 4, 2, 15, 0.5]);
});
