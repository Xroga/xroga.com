import test from 'node:test';
import assert from 'node:assert/strict';
import { createModelProviderClient } from './openaiCompat.js';
import { withStopSignal } from './stopSignal.js';

const model = 'deepseek-v4.1-flash-1214';
const endpoint = { apiKey: 'offline-fixture-key', baseUrl: 'https://api.zurelay.com/v1', apiModel: model, provider: 'zurelay' };
const request = { model, messages: [{ role: 'user' as const, content: 'Fixture' }], max_tokens: 40 };

test('after Stop no model call leaves, and nothing is reserved for it', async () => {
  const original = globalThis.fetch;
  let sent = 0;
  let reserved = 0;
  try {
    globalThis.fetch = async () => { sent++; throw new Error('must not be sent'); };
    const client = createModelProviderClient(endpoint, async () => { reserved++; });
    const stop = new AbortController();
    stop.abort();
    await assert.rejects(withStopSignal(stop.signal, () => client.chat.completions.create(request)));
    assert.equal(sent, 0);
    assert.equal(reserved, 0);
  } finally { globalThis.fetch = original; }
});

test('Stop ends a model call already on the wire', async () => {
  const original = globalThis.fetch;
  let cut = false;
  try {
    globalThis.fetch = (_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { cut = true; reject(init.signal!.reason); }, { once: true });
    });
    const client = createModelProviderClient(endpoint, async () => {});
    const stop = new AbortController();
    const call = withStopSignal(stop.signal, () => client.chat.completions.create(request));
    await new Promise((resolve) => setTimeout(resolve, 20));
    stop.abort();
    await assert.rejects(call);
    assert.equal(cut, true, 'the provider request itself was cancelled');
  } finally { globalThis.fetch = original; }
});

test('a Stop that arrives while the call is being admitted stops it before it is sent', async () => {
  const original = globalThis.fetch;
  let sent = 0;
  try {
    globalThis.fetch = async () => { sent++; throw new Error('must not be sent'); };
    const stop = new AbortController();
    const client = createModelProviderClient(endpoint, async () => { stop.abort(); });
    await assert.rejects(withStopSignal(stop.signal, () => client.chat.completions.create(request)));
    assert.equal(sent, 0);
  } finally { globalThis.fetch = original; }
});
