import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observeSteps, spanMs, stepMs } from './stepTimes';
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
