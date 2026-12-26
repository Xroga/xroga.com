import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import express from 'express';
import router, { sharedTurns } from '../routes/phase1ChatProgress.js';
import { partialReporter } from './progressChannel.js';
import { createTurnRelay, GIVE_UP_SILENT_MS, type TurnEvent } from './turnRelay.js';
import { createTurnStore, followTurn, openTurn, sealTurn, shareTurn, sharingTiming, type TurnCall } from './turnStore.js';

Object.assign(sharingTiming, { beatMs: 10, followMs: 5, lookMs: 200 });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Waits for the thing itself, not for a guessed time: a busy computer takes longer. */
const until = async (ready: () => boolean) => {
  for (const end = Date.now() + 20_000; !ready(); await wait(2)) assert.ok(Date.now() < end, `never happened: ${ready}`);
};
const reply = (text: string): TurnEvent => ({ event: 'result', data: { status: 200, body: { response: text } } });
const draft = (text: string): TurnEvent => ({ event: 'partial', data: { text } });

/** The three database functions of 20261222120000_chat_turns.sql, in memory. The SQL itself is not run here; the audit records its run on Postgres. */
function database() {
  const rows = new Map<string, { sealed: string | null; finished: boolean; stop: boolean; at: number }>();
  const calls: string[] = [];
  const state = { rows, calls, down: false, slowMs: 0, aliveMs: 20_000 };
  const call: TurnCall = async (name, args) => {
    calls.push(name);
    if (state.slowMs) await wait(state.slowMs);
    if (state.down) return { data: null, error: { message: 'unavailable' } };
    const key = `${args.p_user} ${args.p_turn}`;
    const row = rows.get(key);
    const alive = Boolean(row && Date.now() - row.at < state.aliveMs);
    if (name === 'xroga_read_chat_turn') return { data: row ? [{ sealed: row.sealed, finished: row.finished, alive: row.finished || alive }] : [], error: null };
    if (name === 'xroga_stop_chat_turn') {
      const can = Boolean(row && !row.finished && !row.stop && alive);
      if (can) row!.stop = true;
      return { data: can, error: null };
    }
    if (row?.finished) return { data: false, error: null };
    const finished = args.p_finished === true;
    const sealed = args.p_sealed as string | null;
    rows.set(key, { sealed: finished ? sealed : sealed ?? row?.sealed ?? null, finished, stop: row?.stop ?? false, at: Date.now() });
    return { data: row?.stop ?? false, error: null };
  };
  return { ...state, state, call };
}

/** This server's route, with a handler that counts model calls. The other server is driven directly. */
async function serve(db: ReturnType<typeof database>, run: (base: string, state: { calls: number }) => Promise<void>) {
  const state = { calls: 0 };
  const original = sharedTurns.storeFor;
  sharedTurns.storeFor = ((context: { userId: string } | undefined) => context && createTurnStore(context.userId, db.call)) as typeof original;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const userId = String(req.headers['x-test-user'] ?? '');
    Object.assign(req, { userId, tenantContext: { userId } });
    next();
  });
  app.use('/api/phase1', router);
  app.post('/api/phase1/chat', (_req, res) => { state.calls += 1; partialReporter()?.('Written here'); res.json({ response: 'written here' }); });
  const server = app.listen(0);
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/phase1/chat`, state); }
  finally { sharedTurns.storeFor = original; server.closeAllConnections?.(); server.close(); }
}
const ask = (url: string, user: string, turn: string) => fetch(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', 'x-test-user': user, 'x-xroga-turn': turn }, body: '{"message":"x"}',
}).then((res) => res.text());

test('a reconnect that reaches another server gets the draft, the rest and the one reply, with no second model call', async () => {
  const db = database();
  const other = createTurnRelay().start('user-a', 'turn-shared-1');
  other.send(draft('Compound interest is'));
  const shared = shareTurn(createTurnStore('user-a', db.call), 'turn-shared-1', other.state, other.stop);
  const row = () => [...db.rows.values()][0];
  const reads = () => db.calls.filter((name) => name === 'xroga_read_chat_turn').length;
  await until(() => Boolean(row()?.sealed));
  await serve(db, async (url, state) => {
    const answer = ask(`${url}?rejoin=1`, 'user-a', 'turn-shared-1');
    await until(() => reads() > 0);
    const first = row()!.sealed;
    other.send(draft('Compound interest is interest on interest.'));
    await until(() => row()!.sealed !== first);
    const seen = reads();
    await until(() => reads() > seen);
    other.finish(reply('done'));
    shared.finish();
    const text = await answer;
    assert.match(text, /"Compound interest is"[\s\S]*interest on interest[\s\S]*event: result\ndata: .*"done"/);
    assert.equal(text.split('event: result').length, 2, 'one reply');
    assert.equal(state.calls, 0, 'the model is not asked again');
  });
});

test('Stop that reaches another server ends the answer there, and only its owner can press it', async () => {
  const db = database();
  const other = createTurnRelay().start('user-a', 'turn-shared-2');
  shareTurn(createTurnStore('user-a', db.call), 'turn-shared-2', other.state, other.stop);
  await until(() => db.rows.size === 1);
  await serve(db, async (url) => {
    const stop = (user: string) => fetch(`${url}/stop`, { method: 'POST', headers: { 'x-test-user': user, 'x-xroga-turn': 'turn-shared-2' } }).then((res) => res.json());
    assert.deepEqual(await stop('user-b'), { stopped: false });
    const beats = db.calls.length;
    await until(() => db.calls.length > beats + 1);
    assert.equal(other.signal.aborted, false);
    assert.deepEqual(await stop('user-a'), { stopped: true });
    await until(() => other.signal.aborted);
  });
  other.finish(reply('x'));
});

test('another person naming the same turn finds nothing', async () => {
  const db = database();
  const store = createTurnStore('user-a', db.call);
  await store.beat('turn-shared-3', [reply('private')], true);
  await serve(db, async (url, state) => {
    const text = await ask(`${url}?rejoin=1`, 'user-b', 'turn-shared-3');
    assert.doesNotMatch(text, /private/);
    assert.equal(state.calls, 1);
  });
});

test('a server that died mid-answer is not waited for: the request runs here', async () => {
  const db = database();
  await createTurnStore('user-a', db.call).beat('turn-shared-4', [draft('half')], false);
  db.state.aliveMs = -1;
  await serve(db, async (url, state) => {
    assert.match(await ask(`${url}?rejoin=1`, 'user-a', 'turn-shared-4'), /written here/);
    assert.equal(state.calls, 1);
  });
});

test('zero added wait: a first request never reads the database, and a slow or missing one holds nothing up', async () => {
  const db = database();
  db.state.slowMs = 3_000;
  await serve(db, async (url, state) => {
    const started = performance.now();
    assert.match(await ask(url, 'user-a', 'turn-shared-5'), /written here/);
    assert.ok(performance.now() - started < 2_500, 'the answer did not wait for the store');
    assert.ok(!db.calls.includes('xroga_read_chat_turn'));
    db.state.slowMs = 0;
    db.state.down = true;
    assert.match(await ask(`${url}?rejoin=1`, 'user-a', 'turn-shared-6'), /written here/);
    assert.equal(state.calls, 2);
  });
});

test('the kept text cannot be read without the turn id, or as another person', () => {
  const sealed = sealTurn('user-a', 'turn-secret-1', [draft('my private answer')])!;
  assert.doesNotMatch(Buffer.from(sealed, 'base64').toString('latin1'), /private/);
  assert.deepEqual(openTurn('user-a', 'turn-secret-1', sealed), [draft('my private answer')]);
  assert.throws(() => openTurn('user-a', 'turn-secret-2', sealed));
  assert.throws(() => openTurn('user-b', 'turn-secret-1', sealed));
  assert.equal(sealTurn('user-a', 'turn-secret-1', [draft('x'.repeat(3_000_000))]), undefined, 'too large to keep');
});

test('an answer too large to keep is run again rather than shown without its reply', async () => {
  const db = database();
  const store = createTurnStore('user-a', db.call);
  await store.beat('turn-shared-7', [reply('x'.repeat(3_000_000))], true);
  assert.equal(await followTurn(store, 'turn-shared-7', () => assert.fail('nothing to show'), () => true), false);
});

test('a turn its own server gave up stops reporting itself', async () => {
  const db = database();
  const timers: Array<{ run: () => void; ms: number }> = [];
  const turn = createTurnRelay({ later: (run, ms) => { timers.push({ run, ms }); return 0 as unknown as ReturnType<typeof setTimeout>; } }).start('user-a', 'turn-shared-8');
  shareTurn(createTurnStore('user-a', db.call), 'turn-shared-8', turn.state, turn.stop);
  await wait(30);
  timers.filter((one) => one.ms === GIVE_UP_SILENT_MS).at(-1)!.run();
  await wait(20);
  const count = db.calls.length;
  await wait(50);
  assert.equal(db.calls.length, count);
});

test('a server failure that is already over is tried again, not repeated; a refusal is repeated', async () => {
  const stored = (status: number) => ({
    beat: async () => false, stop: async () => false,
    read: async () => ({ events: [{ event: 'result', data: { status, body: {} } }], finished: true, alive: true }),
  });
  for (const [status, followed] of [[500, false], [503, false], [200, true], [402, true]] as const) {
    const seen: unknown[] = [];
    assert.equal(await followTurn(stored(status), 'turn-failed-1', (event) => seen.push(event), () => true), followed, String(status));
    assert.equal(seen.length, followed ? 1 : 0);
  }
});

test('a short database fault does not end sharing: Stop still works and the finished answer is kept', async () => {
  const db = database();
  const store = createTurnStore('user-a', db.call);
  const turn = createTurnRelay().start('user-a', 'turn-shared-9');
  db.state.down = true;
  const shared = shareTurn(store, 'turn-shared-9', turn.state, turn.stop);
  turn.send(draft('half'));
  await until(() => db.calls.length > 1);
  assert.equal(db.rows.size, 0);
  db.state.down = false;
  await until(() => db.rows.size === 1);
  assert.deepEqual((await store.read('turn-shared-9'))?.events, [draft('half')], 'the next report says everything again');
  assert.equal(await store.stop('turn-shared-9'), true);
  await until(() => turn.signal.aborted);

  // Away exactly when the answer ends.
  db.state.down = true;
  turn.finish(reply('whole'));
  const before = db.calls.length;
  shared.finish();
  await until(() => db.calls.length > before);
  db.state.down = false;
  await until(() => [...db.rows.values()][0]!.finished);
  assert.equal((await store.read('turn-shared-9'))?.finished, true);
});

test('a database that never comes back is not asked for ever, and one that hangs is only a missed report', async () => {
  const db = database();
  db.state.down = true;
  const turn = createTurnRelay().start('user-a', 'turn-shared-10');
  const shared = shareTurn(createTurnStore('user-a', db.call), 'turn-shared-10', turn.state, turn.stop);
  turn.finish(reply('x'));
  shared.finish();
  // The first report, then the five tries for the finished answer.
  await until(() => db.calls.length === 6);
  await wait(60);
  assert.equal(db.calls.length, 6);

  sharingTiming.hungMs = 15;
  try {
    let beats = 0;
    const slow = createTurnRelay().start('user-a', 'turn-shared-11');
    const store = { read: async () => undefined, stop: async () => false, beat: () => (++beats === 1 ? new Promise<boolean>(() => {}) : Promise.resolve(false)) };
    const other = shareTurn(store, 'turn-shared-11', slow.state, slow.stop);
    await until(() => beats > 1);
    slow.finish(reply('x'));
    other.finish();
  } finally { sharingTiming.hungMs = 10_000; }
});

test('one failed first look does not run the answer twice, and a missing table is asked once', async () => {
  const db = database();
  await createTurnStore('user-a', db.call).beat('turn-shared-11', [reply('kept')], true);
  let looks = 0;
  const flaky = createTurnStore('user-a', async (name, args) => (++looks === 1 ? { data: null, error: { message: 'blip' } } : db.call(name, args)));
  const seen: TurnEvent[] = [];
  const [followed] = await Promise.all([followTurn(flaky, 'turn-shared-11', (event) => seen.push(event), () => true), wait(50)]);
  assert.equal(followed, true);
  assert.deepEqual([looks, seen.length], [2, 1]);

  looks = 0;
  const without = createTurnStore('user-a', async () => { looks += 1; return { data: null, error: { code: 'PGRST202', message: 'no such function' } }; });
  await assert.rejects(followTurn(without, 'turn-shared-11', () => undefined, () => true));
  assert.equal(looks, 1);
});
