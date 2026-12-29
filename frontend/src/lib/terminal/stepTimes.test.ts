import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeSteps, spanMs, stepMs, KEPT_RUNS, savedTimes, saveTimes } from './stepTimes';
import type { StreamEntry } from './processingStream';

const step = (id: string, state: 'live' | 'done'): StreamEntry => ({ type: 'step', id, text: id, state, family: 'write' });

test('a watched step is timed from start to finish, and a file keeps one clock while written and after', () => {
  let times = observeSteps(undefined, [step('writing:a.js', 'live')], 1_000, true);
  assert.equal(stepMs(times, 'writing:a.js', 6_000), 5_000);
  times = observeSteps(times, [step('file:a.js', 'done')], 9_000, true);
  assert.equal(stepMs(times, 'file:a.js', 60_000), 8_000);
});

test('a step first seen finished takes the time since the one before it', () => {
  let times = observeSteps(undefined, [], 0, true);
  times = observeSteps(times, [step('check:0', 'done')], 4_000, true);
  times = observeSteps(times, [step('check:0', 'done'), step('check:1', 'done')], 7_000, false);
  assert.equal(stepMs(times, 'check:0', 99_000), 4_000);
  assert.equal(stepMs(times, 'check:1', 99_000), 3_000);
});

test('work that was not watched is given no time', () => {
  assert.equal(observeSteps(undefined, [step('a', 'done')], 5, false), undefined);
  assert.equal(stepMs(observeSteps(undefined, [step('a', 'done')], 5, true), 'a', 9_000), undefined);
});

test('steps that ran side by side are not added up twice', () => {
  const times = { last: 0, steps: { a: { start: 0, end: 10_000 }, b: { start: 2_000, end: 8_000 }, c: { start: 20_000, end: 25_000 } } };
  assert.equal(spanMs(times, ['a', 'b', 'c'], 30_000), 15_000);
});

const shelf = () => {
  const held = new Map<string, string>();
  return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value) };
};

test('step times are still there after a reload, and only the newest runs are kept', () => {
  const store = shelf();
  const times = { last: 9, closed: true, steps: { a: { start: 1, end: 9 } } };
  saveTimes('turn:1', times, store);
  assert.deepEqual(savedTimes('turn:1', store), times);
  for (let run = 0; run < KEPT_RUNS; run += 1) saveTimes(`turn:next-${run}`, times, store);
  assert.equal(savedTimes('turn:1', store), undefined);
  assert.deepEqual(savedTimes(`turn:next-${KEPT_RUNS - 1}`, store), times);
});

test('storage that refuses or holds junk shows no times instead of failing', () => {
  const broken = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } };
  assert.equal(savedTimes('turn:1', broken), undefined);
  assert.doesNotThrow(() => saveTimes('turn:1', { last: 1, steps: {} }, broken));
});
