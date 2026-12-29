import assert from 'node:assert/strict';
import test from 'node:test';
import {firstWordRace, ownPace, pacedRace, stallRace} from './stallRace.js';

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

/** An attempt that writes its first piece after `firstAt` ms and finishes `doneAfter` ms later, unless cancelled. */
const writer = (firstAt: number, doneAfter: number, value: string, signal: AbortSignal, claim: () => boolean, shown: string[]) =>
  new Promise<string>((resolve, reject) => {
    const first = setTimeout(() => { if (claim()) shown.push(value); }, firstAt);
    const done = setTimeout(() => resolve(value), firstAt + doneAfter);
    signal.addEventListener('abort', () => { clearTimeout(first); clearTimeout(done); reject(new Error('cancelled')); }, {once: true});
  });

test('an answer that starts writing in time sends one request', async () => {
  let sent = 0; const shown: string[] = [];
  const answer = await firstWordRace((i, signal, claim) => { sent++; return writer(5, 30, 'a', signal, claim, shown); }, undefined, 20);
  assert.equal(answer, 'a');
  assert.equal(sent, 1, 'the first words arrived before the wait, so nothing else was sent, even though the answer took longer');
  assert.deepEqual(shown, ['a']);
});

test('a held answer is raced: the first to write is shown and the other is cancelled at once', async () => {
  const signals: AbortSignal[] = []; const shown: string[] = [];
  const answer = await firstWordRace((index, signal, claim) => {
    signals.push(signal);
    return writer(index ? 5 : 5000, 10, String(index), signal, claim, shown);
  }, undefined, 20);
  assert.equal(answer, '1');
  assert.deepEqual(shown, ['1'], 'only the attempt that wrote first reached the reader');
  assert.equal(signals[0]!.aborted, true, 'the held request was cancelled as soon as the other one wrote');
});

test('a held answer that then writes first keeps the reader, and the second request is cancelled', async () => {
  const signals: AbortSignal[] = []; const shown: string[] = [];
  const answer = await firstWordRace((index, signal, claim) => {
    signals.push(signal);
    return writer(index ? 500 : 40, 10, String(index), signal, claim, shown);
  }, undefined, 20);
  assert.equal(answer, '0');
  assert.deepEqual(shown, ['0']);
  assert.equal(signals[1]!.aborted, true);
});

test('copies keep going while every one before them is held, up to the number given', async () => {
  const signals: AbortSignal[] = []; const shown: string[] = [];
  const answer = await firstWordRace((index, signal, claim) => {
    signals.push(signal);
    return writer(index === 4 ? 5 : 5_000, 5, String(index), signal, claim, shown);
  }, undefined, 20, () => false, 6);
  assert.equal(answer, '4');
  assert.equal(signals.length, 5, 'nothing more is sent once one answers');
  assert.ok(signals.slice(0, 4).every(signal => signal.aborted));
});

test('a failure is never answered with a second request', async () => {
  let sent = 0;
  await assert.rejects(firstWordRace(() => { sent++; return Promise.reject(new Error('refused')); }, undefined, 20), /refused/);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(sent, 1);
});

test('the shown attempt failing part way is the answer, not the other one', async () => {
  const shown: string[] = [];
  await assert.rejects(firstWordRace((index, signal, claim) => index === 0
    ? new Promise<string>((_resolve, reject) => { setTimeout(() => { claim(); shown.push('0'); reject(new Error('cut')); }, 5); })
    : writer(5, 5, '1', signal, claim, shown), undefined, 50), /cut/);
  assert.deepEqual(shown, ['0']);
});

test('the person stopping the answer stops both requests and starts no second one', async () => {
  const stop = new AbortController(); let sent = 0; const shown: string[] = [];
  const pending = firstWordRace((_i, signal, claim) => { sent++; return writer(5000, 10, 'x', signal, claim, shown); }, stop.signal, 30);
  stop.abort();
  await assert.rejects(pending, /cancelled/);
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(sent, 1);
});

test('when the second copy is held too, a third one is sent, never a fourth, and one answer is used', async () => {
  const signals: AbortSignal[] = []; const shown: string[] = [];
  const answer = await firstWordRace((index, signal, claim) => {
    signals.push(signal);
    return writer(index === 2 ? 60 : 5000, 10, String(index), signal, claim, shown);
  }, undefined, 20, undefined, 3);
  assert.equal(answer, '2');
  assert.equal(signals.length, 3);
  assert.deepEqual(shown, ['2']);
  assert.deepEqual(signals.map(signal => signal.aborted), [true, true, false]);
});

test('the wait before a backup request follows what the provider needs now, within limits', () => {
  const pace = ownPace();
  assert.equal(pace.after(), 6_000, 'nothing is known yet');
  for (const ms of [7_000, 7_500, 6_800, 7_200, 7_100, 6_900, 40_000]) pace.note(ms);
  assert.equal(pace.after(), 6_000, 'a few calls prove nothing');
  pace.note(7_300);
  assert.equal(pace.after(), 7_200, 'the middle one: a single held call does not move it');
  for (let i = 0; i < 40; i++) pace.note(500);
  assert.equal(pace.after(), 3_000, 'a fast provider is still given a moment');
  for (let i = 0; i < 40; i++) pace.note(30_000);
  assert.equal(pace.after(), 10_000, 'a slow one never makes the reader wait longer than this for a second try');
});

test('only the first request teaches the pace, and one that was overtaken counts for as long as it was silent', async () => {
  const seen: number[] = [], pace = { note: (ms: number) => { seen.push(ms); }, after: () => 20 };
  const answer = await pacedRace((index, signal, claim) => writer(index ? 5 : 5000, 10, String(index), signal, claim, []), undefined, pace);
  assert.equal(answer, '1');
  assert.equal(seen.length, 1);
  assert.ok(seen[0]! >= 20 && seen[0]! < 2_000, String(seen[0]));
  const stop = new AbortController(), stopped = pacedRace((_index, signal, claim) => writer(5000, 10, 'x', signal, claim, []), stop.signal, pace);
  stop.abort();
  await assert.rejects(stopped);
  assert.equal(seen.length, 1, 'a person pressing Stop says nothing about the provider');
});
