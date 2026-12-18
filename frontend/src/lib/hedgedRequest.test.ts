import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hedgedRequest, planHedgeDelayMs } from './hedgedRequest';

const later = <T>(ms: number, value: T, signal: AbortSignal) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => resolve(value), ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
});

test('a fast first reply is used and no second request is sent', async () => {
  let calls = 0;
  const value = await hedgedRequest(signal => { calls += 1; return later(5, 'first', signal); }, 200);
  assert.equal(value, 'first');
  await new Promise(resolve => setTimeout(resolve, 260));
  assert.equal(calls, 1);
});

test('a slow first reply is not cancelled: it still wins when it arrives before the second', async () => {
  const aborted: number[] = [];
  let calls = 0;
  const value = await hedgedRequest(signal => {
    const call = ++calls;
    signal.addEventListener('abort', () => aborted.push(call), { once: true });
    return later(call === 1 ? 60 : 500, `reply ${call}`, signal);
  }, 20);
  assert.equal(value, 'reply 1');
  assert.equal(calls, 2);
  assert.deepEqual(aborted, [2], 'only the request that lost is cancelled');
});

test('the second request wins when the first is stalled, and the stalled one is cancelled', async () => {
  const aborted: number[] = [];
  let calls = 0;
  const value = await hedgedRequest(signal => {
    const call = ++calls;
    signal.addEventListener('abort', () => aborted.push(call), { once: true });
    return later(call === 1 ? 800 : 10, `reply ${call}`, signal);
  }, 20);
  assert.equal(value, 'reply 2');
  assert.deepEqual(aborted, [1]);
});

test('an error before the second request was sent is reported at once', async () => {
  let calls = 0;
  const started = Date.now();
  await assert.rejects(hedgedRequest(() => { calls += 1; return Promise.reject(new Error('refused')); }, 5_000), /refused/);
  assert.ok(Date.now() - started < 1_000);
  assert.equal(calls, 1);
});

test('when the first fails after the second was sent, the second still decides', async () => {
  let calls = 0;
  const value = await hedgedRequest(signal => {
    const call = ++calls;
    return call === 1 ? new Promise<string>((_, reject) => setTimeout(() => reject(new Error('first failed')), 40)) : later(60, 'reply 2', signal);
  }, 10);
  assert.equal(value, 'reply 2');
});

test('both failing reports the first error', async () => {
  let calls = 0;
  await assert.rejects(hedgedRequest(() => {
    const call = ++calls;
    return new Promise<string>((_, reject) => setTimeout(() => reject(new Error(`failed ${call}`)), call === 1 ? 40 : 20));
  }, 10), /failed 1/);
});

test('the outer signal cancels every request', async () => {
  const outer = new AbortController();
  const aborted: number[] = [];
  let calls = 0;
  const pending = hedgedRequest(signal => {
    const call = ++calls;
    signal.addEventListener('abort', () => aborted.push(call), { once: true });
    return later(1_000, 'never', signal);
  }, 10, outer.signal);
  await new Promise(resolve => setTimeout(resolve, 40));
  outer.abort();
  await assert.rejects(pending, /aborted/);
  assert.deepEqual(aborted.sort(), [1, 2]);
});

test('the wait for a second request follows recent replies, with a starting estimate before that', () => {
  assert.equal(planHedgeDelayMs([], 12_000), 12_000);
  assert.equal(planHedgeDelayMs([3_000, 3_200, 3_100], 12_000), 12_000, 'too few samples');
  assert.equal(planHedgeDelayMs([3_000, 3_200, 3_100, 2_900, 3_300]), 3_300);
  const mixed = [2_000, 2_100, 2_200, 2_300, 2_400, 2_500, 2_600, 2_700, 2_800, 14_000];
  assert.equal(planHedgeDelayMs(mixed), 2_800, 'one slow outlier does not set the wait');
});
