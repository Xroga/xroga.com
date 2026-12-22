import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import express from 'express';
import router from './phase1ChatProgress.js';
import { partialReporter } from '../ai/progressChannel.js';
import { createTurnRelay, GIVE_UP_SILENT_MS, type TurnEvent } from '../ai/turnRelay.js';

/** A chat handler that counts model calls and finishes only when told to. */
async function serve<T>(run: (base: string, state: { calls: number; release: () => void; fail: boolean }) => Promise<T>): Promise<T> {
  const waiting: Array<() => void> = [];
  const state = { calls: 0, release: () => { waiting.splice(0).forEach((finish) => finish()); }, fail: false };
  const app = express();
  app.use(express.json());
  // Stands in for phase1AuthMiddleware: the verified user.
  app.use((req, _res, next) => { (req as unknown as { userId?: string }).userId = String(req.headers['x-test-user'] ?? ''); next(); });
  app.use('/api/phase1', router);
  app.post('/api/phase1/chat', (_req, res) => {
    state.calls += 1;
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

test('another person naming the same turn never sees it: their request runs on its own', async () => {
  await serve(async (base, state) => {
    const first = ask(base, 'user-a', 'turn-cccccccc');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const other = ask(base, 'user-b', 'turn-cccccccc');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(state.calls, 2);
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
    await new Promise((resolve) => setTimeout(resolve, 20));
    state.release();
    assert.equal(frames(await (await pending).text()).at(-1)?.data.status, 503);
    state.fail = false;
    const retry = ask(base, 'user-a', 'turn-dddddddd');
    await new Promise((resolve) => setTimeout(resolve, 20));
    state.release();
    assert.deepEqual(frames(await (await retry).text()).at(-1)?.data, { status: 200, body: { response: 'answer 2' } });
  });
});

test('a turn whose handler goes silent is given up and anyone waiting is told to send again', () => {
  const timers: Array<{ run: () => void; ms: number }> = [];
  const relay = createTurnRelay({ later: (run, ms) => { timers.push({ run, ms }); return 0 as unknown as ReturnType<typeof setTimeout>; } });
  relay.start('user-a', 'turn-eeeeeeee').send({ event: 'partial', data: { text: 'draft' } });
  const heard: TurnEvent[] = [];
  relay.rejoin('user-a', 'turn-eeeeeeee')!.listen((event) => heard.push(event));
  const last = timers.at(-1)!;
  assert.equal(last.ms, GIVE_UP_SILENT_MS);
  last.run();
  assert.equal((heard.at(-1)?.data as { status: number }).status, 504);
  assert.equal(relay.rejoin('user-a', 'turn-eeeeeeee'), undefined);
});
