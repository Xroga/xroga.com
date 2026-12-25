import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callWatchdog, LONGEST_MODEL_CALL_MS, watchSilence } from './openaiCompat.js';
import { STALE_HOLD_MS } from './staleProviderHolds.js';

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close(); } });
}

test('every chunk restarts the silence limit, and the end of the body stops it', async () => {
  let alive = 0;
  let done = 0;
  const watched = watchSilence(new Response(streamOf(['data: a\n\n', 'data: b\n\n', 'data: [DONE]\n\n']), { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    () => { alive++; }, () => { done++; });
  assert.equal(watched.status, 200);
  assert.equal(watched.headers.get('content-type'), 'text/event-stream');
  assert.equal(await watched.text(), 'data: a\n\ndata: b\n\ndata: [DONE]\n\n');
  assert.equal(alive, 4, 'once when headers arrive and once per chunk');
  assert.equal(done, 1);
});

test('a reader that stops early stops the limit too', async () => {
  let done = 0;
  const endless = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array([1])); } });
  const watched = watchSilence(new Response(endless), () => undefined, () => { done++; });
  const reader = watched.body!.getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(done, 1);
});

test('a response with no body has nothing to wait for', () => {
  let done = 0;
  const empty = new Response(null, { status: 204 });
  assert.equal(watchSilence(empty, () => assert.fail('no chunk can arrive'), () => { done++; }), empty);
  assert.equal(done, 1);
});

test('the transport limit counts silence since the last byte, not time since the request began', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./openaiCompat.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /AbortSignal\.timeout\(totalTimeoutMs\)/, 'a total deadline would cut off a reply that is still being written');
  assert.match(source, /response=watchSilence\(response,arm,disarm\)/);
});

test('a reply still arriving is not cut off, a silent call is, and keep-alives alone cannot hold a call open for ever', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const quiet = callWatchdog(1_000);
  quiet.arm();
  for (let second = 0; second < 5; second++) { t.mock.timers.tick(900); quiet.arm(); }
  assert.equal(quiet.signal.aborted, false);
  t.mock.timers.tick(1_000);
  assert.match(String(quiet.signal.reason), /sent nothing for 1s/);

  const trickle = callWatchdog(60_000);
  for (let minute = 0; minute < 60; minute++) { assert.equal(trickle.signal.aborted, false); trickle.arm(); t.mock.timers.tick(60_000 - 1); }
  trickle.arm();
  t.mock.timers.tick(60);
  assert.match(String(trickle.signal.reason), /still sending after 60 minutes/);

  const over = callWatchdog(1_000);
  over.arm();
  over.disarm();
  t.mock.timers.tick(LONGEST_MODEL_CALL_MS);
  assert.equal(over.signal.aborted, false);
  assert.ok(LONGEST_MODEL_CALL_MS < STALE_HOLD_MS, 'a live call is never taken for an abandoned one');
});
