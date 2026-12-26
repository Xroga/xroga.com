import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { historySchema, runsOf, type HistoryStore, type Operation } from './computerHistory.js';
import { historyRoutes } from '../routes/computerDevices.js';

const RUN = '33333333-3333-4333-8333-333333333333', LATER = '44444444-4444-4444-8444-444444444444';
const op = (seq: number, over: Partial<Operation> = {}): Operation => ({ seq, name: 'tool.write', what: 'Wrote a.txt', state: 'done', at: 1_000 + seq * 10, ms: 5, ...over });

test('only plain steps are accepted: no command, no result, no owner', () => {
  assert.ok(historySchema.safeParse({ run: RUN, operations: [op(0)] }).success);
  for (const extra of [{ command: 'x' }, { result: 'x' }, { user_id: RUN }]) assert.equal(historySchema.safeParse({ run: RUN, operations: [{ ...op(0), ...extra }] }).success, false);
  assert.equal(historySchema.safeParse({ run: RUN, operations: [op(0, { what: 'x'.repeat(201) })] }).success, false);
  assert.equal(historySchema.safeParse({ run: 'mine', operations: [op(0)] }).success, false);
});

test('tasks come newest first with their steps in order, and one cut off at its beginning is not shown as whole', () => {
  const rows = [{ run: LATER, ...op(1, { at: 9_010 }) }, { run: LATER, ...op(0, { at: 9_000 }) }, { run: RUN, ...op(3) }, { run: RUN, ...op(2) }];
  const runs = runsOf(rows);
  assert.deepEqual(runs.map(run => [run.run, run.operations.map(item => item.seq), run.ms]), [[LATER, [0, 1], 15]]);
});

test('each person writes, reads and clears only their own history', async () => {
  const kept = new Map<string, Array<Operation & { run: string }>>();
  const store: HistoryStore = {
    add: async (user, run, items) => { kept.set(user, [...kept.get(user) ?? [], ...items.map(item => ({ run, ...item }))]); },
    recent: async user => kept.get(user) ?? [], clear: async user => { kept.delete(user); },
  };
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { (req as { tenantContext?: unknown }).tenantContext = req.headers['x-user'] ? { kind: 'user', userId: String(req.headers['x-user']) } : undefined; next(); });
  app.use('/history', historyRoutes(() => store, context => { if (!context) throw new Error('no owner'); return context as { userId: string }; }));
  const server = app.listen(0); await new Promise(resolve => server.once('listening', resolve));
  const call = (user: string, method = 'GET', body?: unknown) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/history`, { method, headers: { 'content-type': 'application/json', ...(user ? { 'x-user': user } : {}) }, body: body ? JSON.stringify(body) : undefined });
  try {
    assert.equal((await call('alice', 'POST', { run: RUN, operations: [op(0)] })).status, 200);
    assert.equal((await call('alice', 'POST', { run: RUN, operations: [{ ...op(0), command: 'secret' }] })).status, 400);
    assert.deepEqual(await (await call('bob')).json(), { runs: [] });
    assert.equal(((await (await call('alice')).json()) as { runs: unknown[] }).runs.length, 1);
    await call('bob', 'DELETE'); assert.ok(kept.has('alice'));
    await call('alice', 'DELETE'); assert.ok(!kept.has('alice'));
    assert.equal((await call('')).status, 502);
  } finally { server.close(); }
});
