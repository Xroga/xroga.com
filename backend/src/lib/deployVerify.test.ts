import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { deployVerifyTiming, verifyLivePreviewUrl } from './deployVerify.js';

const original = { ...deployVerifyTiming };
afterEach(() => Object.assign(deployVerifyTiming, original));

type Page = { statusCode: number; body: string } | Error;
function serve(pages: Page[], clock: { now: number }) {
  const waits: number[] = [];
  let calls = 0;
  deployVerifyTiming.sleep = async (ms) => { waits.push(ms); clock.now += ms; };
  deployVerifyTiming.get = (async () => {
    const page = pages[Math.min(calls++, pages.length - 1)]!;
    if (page instanceof Error) throw page;
    return { statusCode: page.statusCode, bytes: Buffer.from(page.body) };
  }) as unknown as typeof deployVerifyTiming.get;
  return { waits, calls: () => calls };
}

test('a site that goes live after two checks is reported after 750 ms of waiting, not 6 s', async () => {
  const clock = { now: 0 };
  const run = serve([{ statusCode: 404, body: '' }, new Error('reset'), { statusCode: 200, body: '<!DOCTYPE html><p>hi</p>' }], clock);
  assert.equal(await verifyLivePreviewUrl('https://example.com/', 60_000, () => clock.now), true);
  assert.deepEqual(run.waits, [250, 500]);
});

test('waits double up to 3 s and the last wait stops at the deadline', async () => {
  const clock = { now: 0 };
  const run = serve([{ statusCode: 503, body: '' }], clock);
  assert.equal(await verifyLivePreviewUrl('https://example.com/', 10_000, () => clock.now), false);
  assert.deepEqual(run.waits, [250, 500, 1000, 2000, 3000, 3000, 250]);
  assert.equal(clock.now, 10_000);
});

test('a 200 placeholder or non-HTML body waits before checking again instead of looping at once', async () => {
  const clock = { now: 0 };
  const run = serve([{ statusCode: 200, body: 'Site not found' }, { statusCode: 200, body: 'plain text' }, { statusCode: 200, body: '<html></html>' }], clock);
  assert.equal(await verifyLivePreviewUrl('https://example.com/', 60_000, () => clock.now), true);
  assert.equal(run.calls(), 3);
  assert.deepEqual(run.waits, [250, 500]);
});

test('an unsafe address or wait is refused without any request', async () => {
  const clock = { now: 0 };
  const run = serve([{ statusCode: 200, body: '<html>' }], clock);
  assert.equal(await verifyLivePreviewUrl('http://127.0.0.1/', 1_000, () => clock.now), false);
  assert.equal(await verifyLivePreviewUrl('https://example.com/', 0, () => clock.now), false);
  assert.equal(run.calls(), 0);
});
