import assert from 'node:assert/strict';
import test from 'node:test';

// The local disposable sign-in realm with a dummy public key: nothing here reaches a real project.
process.env.NEXT_PUBLIC_XROGA_AUTH_PROJECT_REF = 'local-disposable';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_reconnect_test';
const phase1ChatWithProgress: typeof import('./api').phase1ChatWithProgress = async (...args) => (await import('./api')).phase1ChatWithProgress(...args);

const sse = (...events: Array<[string, unknown]>) => events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');

/** A stream that sends some frames and then breaks, as a dropped connection does. */
const breaking = (text: string) => new Response(new ReadableStream<Uint8Array>({
  start(controller) { controller.enqueue(new TextEncoder().encode(text)); },
  pull(controller) { controller.error(new TypeError('network connection was lost')); },
}), { headers: { 'content-type': 'text/event-stream' } });

function withFetch(replies: Array<() => Response>) {
  const turns: string[] = [];
  const stops: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const turn = String((init.headers as Record<string, string>)['X-Xroga-Turn']);
    if (String(url).endsWith('/api/phase1/chat/stop')) { stops.push(turn); return Response.json({ stopped: true }); }
    turns.push(turn);
    return replies.shift()!();
  }) as typeof fetch;
  return { turns, stops, restore: () => { globalThis.fetch = original; } };
}

test('a stream that breaks mid-answer rejoins the same turn and returns the one finished reply', async () => {
  const mock = withFetch([
    () => breaking(sse(['partial', { text: 'Compound interest is' }])),
    () => new Response(sse(['partial', { text: 'Compound interest is interest on interest.' }], ['result', { status: 200, body: { response: 'done' } }]), { headers: { 'content-type': 'text/event-stream' } }),
  ]);
  try {
    const drafts: string[] = [];
    const result = await phase1ChatWithProgress({ message: 'Explain compound interest' }, { onPartial: (text) => drafts.push(text), waits: [0] });
    assert.deepEqual(result, { response: 'done' });
    assert.equal(mock.turns.length, 2);
    assert.equal(mock.turns[0], mock.turns[1], 'the reconnect names the same turn');
    assert.match(mock.turns[0]!, /^[A-Za-z0-9_-]{8,80}$/);
    assert.equal(drafts.at(-1), 'Compound interest is interest on interest.');
  } finally { mock.restore(); }
});

test('a refusal or server error is not repeated', async () => {
  const mock = withFetch([() => new Response(sse(['result', { status: 402, body: { error: 'Out of actions' } }]), { headers: { 'content-type': 'text/event-stream' } })]);
  try {
    await assert.rejects(phase1ChatWithProgress({ message: 'x' }, { waits: [0, 0] }), /Out of actions/);
    assert.equal(mock.turns.length, 1);
  } finally { mock.restore(); }
});

test('Stop ends it: no reconnect, and the server is told to stop that same turn', async () => {
  const controller = new AbortController();
  const mock = withFetch([() => { controller.abort(); return breaking(''); }]);
  try {
    await assert.rejects(phase1ChatWithProgress({ message: 'x' }, { signal: controller.signal, waits: [0, 0] }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(mock.turns.length, 1);
    assert.deepEqual(mock.stops, mock.turns, 'Stop names the turn that was running');
  } finally { mock.restore(); }
});

test('a broken connection is not Stop: nothing is stopped, the turn is rejoined', async () => {
  const mock = withFetch([
    () => breaking(''),
    () => new Response(sse(['result', { status: 200, body: { response: 'done' } }]), { headers: { 'content-type': 'text/event-stream' } }),
  ]);
  try {
    await phase1ChatWithProgress({ message: 'x' }, { waits: [0] });
    assert.deepEqual(mock.stops, []);
  } finally { mock.restore(); }
});

test('Stop after the answer has arrived sends nothing', async () => {
  const controller = new AbortController();
  const mock = withFetch([() => new Response(sse(['result', { status: 200, body: { response: 'done' } }]), { headers: { 'content-type': 'text/event-stream' } })]);
  try {
    await phase1ChatWithProgress({ message: 'x' }, { signal: controller.signal });
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(mock.stops, []);
  } finally { mock.restore(); }
});

test('it gives up after the last reconnect and says the reply was cut off', async () => {
  const mock = withFetch([() => breaking(''), () => breaking(''), () => breaking('')]);
  try {
    await assert.rejects(phase1ChatWithProgress({ message: 'x' }, { waits: [0, 0] }), /connection broke/);
    assert.equal(mock.turns.length, 3);
  } finally { mock.restore(); }
});

test('only a reconnect asks the server to look for the answer elsewhere', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(String(url));
    return urls.length === 1 ? breaking('') : new Response(sse(['result', { status: 200, body: { response: 'done' } }]), { headers: { 'content-type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    await phase1ChatWithProgress({ message: 'x' }, { waits: [0] });
    assert.deepEqual(urls.map((url) => new URL(url).search), ['', '?rejoin=1']);
  } finally { globalThis.fetch = original; }
});
