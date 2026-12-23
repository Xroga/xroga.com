import assert from 'node:assert/strict';
import test from 'node:test';
import { runBuilderAttempt } from './builderAttempt.js';
import { withSentEstimate } from './openaiCompat.js';
import { getProviderEntitlementStatus, resetProviderBudgetMemoryForTests, withProviderReservation } from './providerBudget.js';
import { stallGuard } from './stall.js';
import { firstWordRace, lost, stallRace, wasSuperseded } from '../workers/stallRace.js';

const userId = '44444444-4444-4444-8444-444444444444';
const modelId = 'deepseek_v4_1_flash_1017' as const;
const messages = [{ role: 'user', content: 'x'.repeat(400) }];
const aborted = () => new Error('Request was aborted.');
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** What one failed call leaves of the balance, in percent. */
async function left(fail: () => Promise<never>, giveBack?: () => 'superseded' | undefined): Promise<number> {
  resetProviderBudgetMemoryForTests();
  await assert.rejects(withProviderReservation({ userId, modelId, estimatedInputTokens: 100, maximumOutputTokens: 393_216,
    ...(giveBack ? { giveBack } : {}), execute: fail }));
  return (await getProviderEntitlementStatus(userId)).capacityRemainingPercent ?? -1;
}

test('a call that never left holds nothing', async () => {
  assert.equal(await left(async () => { throw withSentEstimate(aborted(), false, modelId, messages); }), 100);
});

test('a Stop or a silent timeout keeps the record of what was used', async () => {
  for (const how of ['stop', 'silence'] as const) {
    const stop = new AbortController();
    if (how === 'stop') setTimeout(() => stop.abort(), 5);
    const percent = await left(() => runBuilderAttempt<never>(({ signal }) => new Promise((_resolve, reject) =>
      signal.addEventListener('abort', () => reject(withSentEstimate(aborted(), true, modelId, messages)), { once: true })),
      { signal: stop.signal, budget: { firstTokenMs: how === 'silence' ? 5 : 60_000 } }) as Promise<never>);
    assert.ok(percent > 99.9, `${how} left ${percent}`);
  }
});

test('a superseded copy is given back whole', async () => {
  const cut = Object.assign(aborted(), { xrogaStreamed: { modelId, inputTokens: 9_000_000, outputTokens: 0 } });
  assert.ok(await left(async () => { throw cut; }) < 100);
  assert.equal(await left(async () => { throw cut; }, () => 'superseded'), 100);
});

const held = (signal: AbortSignal) => new Promise<never>((_resolve, reject) => signal.addEventListener('abort', () => reject(aborted()), { once: true }));

test('only the copy that lost the race is marked', async () => {
  const signals: AbortSignal[] = [];
  await stallRace<unknown>((index, signal) => { signals.push(signal); return index ? Promise.resolve('b') : held(signal); }, new AbortController().signal, 5);
  assert.deepEqual(signals.map(wasSuperseded), [true, false]);
  signals.length = 0;
  await firstWordRace<unknown>(async (index, signal, claim) => { signals.push(signal); if (!index) { await pause(30); claim(); return 'a'; } return held(signal); }, undefined, 5);
  assert.deepEqual(signals.map(wasSuperseded), [false, true]);
});

test('a Stop with both copies out charges one of them, not two', async () => {
  for (const race of [stallRace, (attempt: never, signal: AbortSignal, ms: number) => firstWordRace(attempt, signal, ms)] as Array<typeof stallRace>) {
    const stop = new AbortController(); const signals: AbortSignal[] = [];
    const run = race<unknown>((_index, signal) => { signals.push(signal); return held(signal); }, stop.signal, 5);
    setTimeout(() => stop.abort(), 25);
    await assert.rejects(run);
    assert.deepEqual(signals.map(signal => signal.aborted), [true, true]);
    assert.deepEqual(signals.map(wasSuperseded), [false, true]);
  }
});

test('the second copy, once it is the answer, is charged like any other when stopped', async () => {
  const stop = new AbortController(); const signals: AbortSignal[] = [];
  const run = firstWordRace<unknown>(async (index, signal, claim) => { signals.push(signal); if (index) claim(); return held(signal); }, stop.signal, 5);
  setTimeout(() => stop.abort(), 25);
  await assert.rejects(run);
  assert.deepEqual(signals.map(wasSuperseded), [true, false]);
});

test('a first computer step the page dropped unread is given back, both copies of it', async () => {
  const page = new AbortController(); const signals: AbortSignal[] = [];
  const run = firstWordRace<unknown>((_index, signal) => { signals.push(signal); return held(signal); }, stallGuard(page.signal).signal, 5);
  setTimeout(() => page.abort(lost()), 25);
  await assert.rejects(run);
  assert.deepEqual(signals.map(wasSuperseded), [true, true]);
});
