import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { retryProviderRefusal } from './providerRefusalRetry.js';

const failing = (status: number | undefined, times: number, extra: object = {}) => {
  let calls = 0;
  return {
    run: async () => { calls += 1; if (calls <= times) throw Object.assign(new Error('x'), { status }, extra); return 'built'; },
    count: () => calls,
  };
};
const quick = { delaysMs: [1, 1, 1] };

test('a rate-limited request is asked again and the build continues', async () => {
  for (const status of [429]) {
    const call = failing(status, 2);
    assert.equal(await retryProviderRefusal(call.run, quick), 'built');
    assert.equal(call.count(), 3);
  }
});

test('it gives up after the last wait, and never repeats a request that may have been answered', async () => {
  const busy = failing(429, 9);
  await assert.rejects(retryProviderRefusal(busy.run, quick));
  assert.equal(busy.count(), 4);
  for (const call of [failing(500, 1), failing(503, 1), failing(undefined, 1), failing(401, 1), failing(429, 1, { code: 'RUN_STATE_CONFLICT' })]) {
    await assert.rejects(retryProviderRefusal(call.run, quick));
    assert.equal(call.count(), 1);
  }
});

test('stopping the build ends the wait at once', async () => {
  const stop = new AbortController(), call = failing(429, 9);
  const running = retryProviderRefusal(call.run, { delaysMs: [60_000], signal: stop.signal, onWait: () => stop.abort() });
  await assert.rejects(running, { code: 'BUILD_CANCELLED' });
  assert.equal(call.count(), 1);
});

test('both building paths wait out a rate limit', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('./pipeline.ts'), /retryProviderRefusal\(/);
  assert.match(read('./softwareAgent/xrogaAgentModel.ts'), /retryProviderRefusal\(/);
});
