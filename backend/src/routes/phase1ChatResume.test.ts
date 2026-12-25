import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import express from 'express';
import router from './phase1ChatProgress.js';
import { partialReporter } from '../ai/progressChannel.js';
import { REJOINED_SPELLS, createTurnRelay, GIVE_UP_SILENT_MS, type TurnEvent } from '../ai/turnRelay.js';
import { currentStopSignal, endOfInterest } from '../ai/stopSignal.js';

const stopTurn = (base: string, user: string, turn: string) => fetch(`${base}/api/phase1/chat/stop`, {
  method: 'POST', headers: { 'x-test-user': user, 'x-xroga-turn': turn },
}).then(async (res) => ({ status: res.status, body: await res.json() as Record<string, unknown> }));

/** A chat handler that counts model calls and finishes only when told to. */
async function serve<T>(run: (base: string, state: { calls: number; release: () => void; fail: boolean; stops: Array<AbortSignal | undefined>; searches: AbortSignal[] }) => Promise<T>): Promise<T> {
  const waiting: Array<() => void> = [];
  const state = { calls: 0, release: () => { waiting.splice(0).forEach((finish) => finish()); }, fail: false, stops: [] as Array<AbortSignal | undefined>, searches: [] as AbortSignal[] };
  const app = express();
  app.use(express.json());
  // Stands in for phase1AuthMiddleware: the verified user.
  app.use((req, _res, next) => { (req as unknown as { userId?: string }).userId = String(req.headers['x-test-user'] ?? ''); next(); });
  app.use('/api/phase1', router);
  app.post('/api/phase1/chat', (_req, res) => {
    state.calls += 1;
    state.stops.push(currentStopSignal());
    state.searches.push(endOfInterest(res).signal);
    partialReporter()?.('The answer so far');
    const call = state.calls;
    waiting.push(() => (state.fail ? res.status(503).json({ error: 'busy' }) : res.json({ response: `answer ${call}` })));
  });
  const server = app.listen(0);
  try { return await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, state); }
  finally { server.closeAllConnections?.(); server.close(); }
}

const ask = (base: string, user: string, turn: string, signal?: AbortSignal) => fetch(`${base}/api/phase1/chat`, {
  method: 'POST', signal,
  headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', 'x-test-user': user, 'x-xroga-turn': turn },
  body: JSON.stringify({ message: 'Explain compound interest' }),
});

const frames = (text: string) => text.split('\n\n').filter((block) => block.startsWith('event:')).map((block) => {
  const [event, data] = block.split('\n');
  return { event: event!.slice(7), data: JSON.parse(data!.slice(6)) as Record<string, unknown> };
});

/** Reads until a partial arrives, then drops the connection, as a phone losing signal would. */
async function dropAfterFirstPartial(res: Response, controller: AbortController) {
  const reader = res.body!.getReader();
  let text = '';
  while (!text.includes('event: partial')) {
    const { value, done } = await reader.read();
    if (done) break;
    text += new TextDecoder().decode(value);
  }
  controller.abort();
  await reader.cancel().catch(() => {});
}

test('a connection dropped mid-answer is rejoined with the finished reply: one model call, one result', async () => {
  await serve(async (base, state) => {
    const first = new AbortController();
    await dropAfterFirstPartial(await ask(base, 'user-a', 'turn-aaaaaaaa', first.signal), first);
    state.release();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const again = frames(await (await ask(base, 'user-a', 'turn-aaaaaaaa')).text());
    assert.deepEqual(again.at(-1), { event: 'result', data: { status: 200, body: { response: 'answer 1' } } });
    assert.equal(state.calls, 1, 'the model was not asked again');
  });
});

test('a reconnect while the answer is still being written sees the draft first, then the rest live', async () => {
  await serve(async (base, state) => {
    const first = new AbortController();
    await dropAfterFirstPartial(await ask(base, 'user-a', 'turn-bbbbbbbb', first.signal), first);
    const rejoined = ask(base, 'user-a', 'turn-bbbbbbbb');
    await new Promise((resolve) => setTimeout(resolve, 30));
    state.release();
    const all = frames(await (await rejoined).text());
    assert.equal(all.find((frame) => frame.event === 'partial')?.data.text, 'The answer so far');
    assert.equal(all.at(-1)?.event, 'result');
    assert.equal(all.filter((frame) => frame.event === 'result').length, 1);
    assert.equal(state.calls, 1);
  });
});

/** Waits for the request itself, not for a guessed time: a busy computer takes longer. */
const reached = async (state: { calls: number }, calls: number) => { while (state.calls < calls) await new Promise((resolve) => setTimeout(resolve, 2)); };

test('another person naming the same turn never sees it: their request runs on its own', async () => {
  await serve(async (base, state) => {
    const first = ask(base, 'user-a', 'turn-cccccccc');
    await reached(state, 1);
    const other = ask(base, 'user-b', 'turn-cccccccc');
    await reached(state, 2);
    state.release();
    const otherFrames = frames(await (await other).text());
    assert.deepEqual(otherFrames.at(-1)?.data, { status: 200, body: { response: 'answer 2' } });
    await (await first).text();
  });
});

test('a server failure is not replayed: asking again runs again', async () => {
  await serve(async (base, state) => {
    state.fail = true;
    const pending = ask(base, 'user-a', 'turn-dddddddd');
    await reached(state, 1);
    state.release();
    assert.equal(frames(await (await pending).text()).at(-1)?.data.status, 503);
    state.fail = false;
    const retry = ask(base, 'user-a', 'turn-dddddddd');
    await reached(state, 2);
    state.release();
    assert.deepEqual(frames(await (await retry).text()).at(-1)?.data, { status: 200, body: { response: 'answer 2' } });
  });
});

test('a dropped connection does not stop the answer, Stop does, and only its owner can press it', async () => {
  await serve(async (base, state) => {
    const first = new AbortController();
    await dropAfterFirstPartial(await ask(base, 'user-a', 'turn-ffffffff', first.signal), first);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const signal = state.stops[0];
    assert.ok(signal, 'the handler runs with a stop signal');
    assert.equal(signal.aborted, false, 'losing the connection keeps the answer going, to be rejoined');

    assert.deepEqual(await stopTurn(base, 'user-b', 'turn-ffffffff'), { status: 200, body: { stopped: false } });
    assert.equal(signal.aborted, false, 'another person cannot stop it');

    assert.deepEqual(await stopTurn(base, 'user-a', 'turn-ffffffff'), { status: 200, body: { stopped: true } });
    assert.equal(signal.aborted, true);
    assert.deepEqual(await stopTurn(base, 'user-a', 'turn-ffffffff'), { status: 200, body: { stopped: false } });
    state.release();
  });
});

test('Stop needs a signed-in person and a valid turn id', async () => {
  await serve(async (base) => {
    assert.equal((await stopTurn(base, '', 'turn-gggggggg')).status, 401);
    assert.equal((await stopTurn(base, 'user-a', 'bad')).status, 400);
    assert.deepEqual((await stopTurn(base, 'user-a', 'turn-unknown1')).body, { stopped: false });
  });
});

test('a finished answer cannot be stopped', () => {
  const relay = createTurnRelay({ later: () => 0 as unknown as ReturnType<typeof setTimeout> });
  const turn = relay.start('user-a', 'turn-hhhhhhhh');
  turn.finish({ event: 'result', data: { status: 200, body: {} } });
  assert.equal(relay.stop('user-a', 'turn-hhhhhhhh'), false);
  assert.equal(turn.signal.aborted, false);
});

test('a turn whose handler goes silent is given up and anyone waiting is told to send again', () => {
  const timers: Array<{ run: () => void; ms: number }> = [];
  const relay = createTurnRelay({ later: (run, ms) => { timers.push({ run, ms }); return 0 as unknown as ReturnType<typeof setTimeout>; } });
  relay.start('user-a', 'turn-eeeeeeee').send({ event: 'partial', data: { text: 'draft' } });
  const heard: TurnEvent[] = [];
  relay.rejoin('user-a', 'turn-eeeeeeee')!.listen((event) => heard.push(event));
  assert.equal(timers.at(-1)!.ms, GIVE_UP_SILENT_MS);
  // Someone is waiting for it: longer than any model call may run, but not for ever.
  for (let spell = 1; spell < REJOINED_SPELLS; spell += 1) { timers.at(-1)!.run(); assert.equal(heard.length, 0, String(spell)); }
  timers.at(-1)!.run();
  assert.equal((heard.at(-1)?.data as { status: number }).status, 504);
  assert.equal(relay.rejoin('user-a', 'turn-eeeeeeee'), undefined);
});

test('a web search behind a rejoinable answer survives a dropped connection and ends on Stop', async () => {
  await serve(async (base, state) => {
    const first = new AbortController();
    await dropAfterFirstPartial(await ask(base, 'user-a', 'turn-iiiiiiii', first.signal), first);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(state.searches[0]!.aborted, false, 'ending it would run and charge the same question twice');
    await stopTurn(base, 'user-a', 'turn-iiiiiiii');
    assert.equal(state.searches[0]!.aborted, true);

    // A client that cannot rejoin: its search ends with its connection.
    const plain = new AbortController();
    const gone = fetch(`${base}/api/phase1/chat`, { method: 'POST', signal: plain.signal, headers: { 'Content-Type': 'application/json', 'x-test-user': 'user-a' }, body: '{}' }).catch(() => undefined);
    while (state.searches.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(state.searches[1]!.aborted, false);
    plain.abort();
    await gone;
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(state.searches[1]!.aborted, true);
  });
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('./phase1.ts', import.meta.url), 'utf8'), /const interest = endOfInterest\(res\)[\s\S]*searchSignal = !detached \? interest\.signal[\s\S]*signal: searchSignal/, 'the real answer route uses it');
});

test('giving a silent turn up ends its model call, but never while its own connection is open', () => {
  const timers: Array<() => void> = [];
  const relay = createTurnRelay({ later: (run) => { timers.push(run); return 0 as unknown as ReturnType<typeof setTimeout>; } });
  let open = true;
  const turn = relay.start('user-a', 'turn-jjjjjjjj', () => open);
  timers.at(-1)!();
  assert.equal(turn.signal.aborted, false);
  assert.ok(relay.rejoin('user-a', 'turn-jjjjjjjj'), 'still known, so sending it again rejoins it');
  open = false;
  timers.at(-1)!();
  assert.equal(turn.signal.aborted, true);
  assert.equal(relay.rejoin('user-a', 'turn-jjjjjjjj'), undefined);
});

test('a person who rejoined is waited with after their first connection dropped, and leaving again ends the wait', () => {
  const timers: Array<() => void> = [];
  const relay = createTurnRelay({ later: (run) => { timers.push(run); return 0 as unknown as ReturnType<typeof setTimeout>; } });
  const turn = relay.start('user-a', 'turn-kkkkkkkk', () => false);
  const heard: TurnEvent[] = [];
  const leave = relay.rejoin('user-a', 'turn-kkkkkkkk')!.listen((event) => heard.push(event));
  timers.at(-1)!();
  assert.deepEqual([turn.signal.aborted, heard.length], [false, 0]);
  leave();
  timers.at(-1)!();
  assert.equal(turn.signal.aborted, true);
});
