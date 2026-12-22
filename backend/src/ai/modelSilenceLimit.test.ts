import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchSilence } from './openaiCompat.js';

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
