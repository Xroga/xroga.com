import assert from 'node:assert/strict';
import test from 'node:test';

process.env.NEXT_PUBLIC_XROGA_AUTH_PROJECT_REF = 'local-disposable';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_timing_test';

const measures = (turn: string) => performance.getEntriesByType('measure').filter((one) => one.name.startsWith(`xroga:turn:${turn}:`)) as PerformanceMeasure[];

test('the first words are handed over before the reply ends, and the whole turn is one trace', async () => {
  const { phase1ChatWithProgress } = await import('./api');
  const encoder = new TextEncoder();
  let feed!: ReadableStreamDefaultController<Uint8Array>;
  const send = (event: string, data: unknown) => feed.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response(new ReadableStream<Uint8Array>({ start(controller) { feed = controller; send('progress', { status: 'preparing_answer' }); send('partial', { text: 'First' }); } }), { headers: { 'content-type': 'text/event-stream' } })) as typeof fetch;
  try {
    let first!: () => void;
    const words = new Promise<void>((done) => { first = done; });
    let finished = false;
    const answer = phase1ChatWithProgress({ message: 'x' }, { turnId: 'timing-turn', onPartial: () => first() }).then((result) => { finished = true; return result; });
    // The reply is not sent until these words have arrived, so waiting for the whole answer would never end.
    await words;
    assert.equal(finished, false);
    send('timing', { id: 'timing-turn', spans: [{ name: 'model_sent', at: 4 }] });
    send('result', { status: 200, body: { response: 'First and last' } });
    feed.close();
    assert.deepEqual(await answer, { response: 'First and last' });
    const trace = measures('timing-turn');
    assert.deepEqual(trace.map((one) => one.name.split(':').at(-1)).sort(), ['connected', 'finished', 'first_progress', 'first_words', 'server']);
    const at = (name: string) => trace.find((one) => one.name.endsWith(`:${name}`))!;
    assert.ok(at('connected').duration <= at('first_words').duration && at('first_words').duration <= at('finished').duration);
    assert.deepEqual(at('server').detail, { turn: 'timing-turn', spans: [{ name: 'model_sent', at: 4 }] });
  } finally { globalThis.fetch = original; }
});

test('old turns are cleared, and a browser without timing still answers', async () => {
  const { turnTiming } = await import('./turnTiming');
  for (let i = 0; i < 40; i++) turnTiming(`old-${i}-end`)('finished');
  assert.equal(measures('old-0-end').length, 0);
  assert.equal(measures('old-39-end').length, 1);
  assert.doesNotThrow(() => turnTiming('none', {} as Performance)('finished'));
});

test('the planning call is timed too, and the answer says which plan it came from', async () => {
  const { api, phase1ChatWithProgress } = await import('./api');
  const sent: Array<{ turn?: string; body: Record<string, unknown> }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push({ turn: new Headers(init.headers).get('x-xroga-turn') ?? undefined, body: JSON.parse(String(init.body)) });
    return Response.json(sent.length === 1 ? { dispatch: 'chat', goalContract: { goal: 'x' } } : { response: 'done' });
  }) as typeof fetch;
  try {
    const plan = await api.phase1.plan('x');
    assert.deepEqual(measures(sent[0]!.turn!).map((one) => one.name.split(':').at(-1)), ['planned']);
    await phase1ChatWithProgress({ message: 'x', goalContract: plan.goalContract });
    assert.equal(sent[1]!.body.planTurn, sent[0]!.turn);
    assert.notEqual(sent[1]!.turn, sent[0]!.turn, 'the answer keeps an id of its own');
    await phase1ChatWithProgress({ message: 'y' });
    assert.equal('planTurn' in sent[2]!.body, false);
  } finally { globalThis.fetch = original; }
});
