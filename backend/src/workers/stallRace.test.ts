import assert from 'node:assert/strict';
import test from 'node:test';
import {stallRace} from './stallRace.js';

const later = <T>(ms: number, value: T, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => resolve(value), ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('cancelled')); }, {once: true});
});
const live = () => new AbortController().signal;

test('an answer in time sends one request', async () => {
  let sent = 0;
  assert.equal(await stallRace((_i, signal) => { sent++; return later(5, 'a', signal); }, live(), 50), 'a');
  assert.equal(sent, 1);
});

test('a stalled request is raced by a second one, and the loser is cancelled', async () => {
  const signals: AbortSignal[] = [];
  const answer = await stallRace((index, signal) => { signals.push(signal); return later(index ? 5 : 5000, index, signal); }, live(), 20);
  assert.equal(answer, 1);
  assert.equal(signals[0]!.aborted, true);
});

test('a failure is not retried', async () => {
  let sent = 0;
  await assert.rejects(stallRace(async () => { sent++; throw new Error('denied'); }, live(), 20), /denied/);
  assert.equal(sent, 1);
});

test('the first answer still counts when the second attempt fails', async () => {
  const answer = await stallRace((index, signal) => index ? Promise.reject(new Error('busy')) : later(40, 'slow', signal), live(), 10);
  assert.equal(answer, 'slow');
});
