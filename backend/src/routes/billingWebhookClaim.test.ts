import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import router, { CLAIM_LEASE_MS, membershipOf } from './billingWebhook.js';
import { BillingService } from '../services/BillingService.js';

type Row = Record<string, unknown>;

/** The delivery table, held in memory and answering the same filters the database would. */
function deliveries() {
  const rows: Row[] = [];
  const matches = (row: Row, url: URL) => [...url.searchParams].every(([name, rule]) => {
    if (['select', 'limit', 'columns'].includes(name)) return true;
    const [, how, wanted] = /^(\w+)\.(.*)$/s.exec(rule)!;
    const value = String(row[name] ?? '');
    return how === 'eq' ? value === wanted : how === 'gt' ? value > wanted! : how === 'like' ? value.startsWith(wanted!.replace(/%$/, '')) : assert.fail(`unexpected filter ${rule}`);
  });
  const answer = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, '/rest/v1/webhook_deliveries');
    if (init?.method === 'POST') {
      const row = JSON.parse(String(init.body)) as Row;
      if (rows.some((one) => one.delivery_id === row.delivery_id)) return Response.json({ code: '23505', message: 'duplicate' }, { status: 409 });
      rows.push({ received_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...row });
      return new Response(null, { status: 201 });
    }
    const found = rows.filter((row) => matches(row, url));
    if (init?.method === 'PATCH') {
      found.forEach((row) => Object.assign(row, JSON.parse(String(init.body))));
      return url.searchParams.has('select') ? Response.json(found.map((row) => ({ ...row }))) : new Response(null, { status: 204 });
    }
    return Response.json(found.map((row) => ({ ...row })));
  };
  return { rows, answer };
}

const names = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'WHOP_WEBHOOK_SECRET'] as const;

async function setup(t: test.TestContext, handle: (event: { type?: string }) => Promise<{ fulfilled: boolean }>) {
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'fixture-only', WHOP_WEBHOOK_SECRET: 'synthetic-fixture-signing-key' });
  const realFetch = globalThis.fetch;
  const table = deliveries();
  globalThis.fetch = async (input, init) => table.answer(input as string, init);
  t.mock.method(BillingService, 'handleWebhookEvent', handle as never);
  for (const kind of ['error', 'info', 'warn'] as const) t.mock.method(console, kind, () => {});
  const server = express().use(router).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    globalThis.fetch = realFetch;
    server.close();
    await once(server, 'close');
    for (const name of names) if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
  });
  const { port } = server.address() as { port: number };
  const send = async (id: string, event: object) => {
    const raw = JSON.stringify(event), timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', process.env.WHOP_WEBHOOK_SECRET!).update(`${id}.${timestamp}.${raw}`).digest('base64');
    return (await realFetch(`http://127.0.0.1:${port}/whop`, { method: 'POST', body: raw,
      headers: { 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` } })).status;
  };
  return { rows: table.rows, send };
}

const payment = { type: 'payment.succeeded', data: { id: 'pay_1' } };
const expired = () => new Date(Date.now() - CLAIM_LEASE_MS - 1_000).toISOString();

test('a payment whose server died after saving the receipt is applied by the next delivery', async (t) => {
  let applied = 0;
  const { rows, send } = await setup(t, async () => { applied++; if (applied === 1) throw new Error('first try'); return { fulfilled: true }; });
  assert.equal(await send('msg_1', payment), 500);
  // What a server that stopped half way leaves behind.
  Object.assign(rows[0]!, { status: 'processing', updated_at: new Date().toISOString() });
  assert.equal(await send('msg_1', payment), 503, 'a live handler keeps its claim');
  assert.equal(applied, 1);
  rows[0]!.updated_at = expired();
  assert.equal(await send('msg_1', payment), 200);
  assert.equal(applied, 2);
  assert.deepEqual([rows[0]!.status, rows[0]!.attempt_count], ['completed', 2]);
  assert.equal(await send('msg_1', payment), 200);
  assert.equal(applied, 2, 'a completed delivery is never applied again');
});

test('only one of two deliveries takes over, and the handler that lost its claim cannot change the outcome', async (t) => {
  const waiting: Array<(fail: boolean) => void> = [];
  const { rows, send } = await setup(t, () => new Promise((done, fail) => waiting.push((bad) => (bad ? fail(new Error('late failure')) : done({ fulfilled: true })))));
  const until = async (count: number) => { while (waiting.length < count) await new Promise((next) => setTimeout(next, 5)); };
  const slow = send('msg_2', payment);
  await until(1);
  rows[0]!.updated_at = expired();
  const race = [send('msg_2', payment), send('msg_2', payment)];
  await until(2);
  assert.equal(await Promise.race(race), 503);
  assert.equal(waiting.length, 2, 'one takeover only');
  waiting[0]!(true);
  assert.equal(await slow, 500);
  assert.deepEqual([rows[0]!.status, rows[0]!.attempt_count], ['processing', 2], 'the newer claim stands');
  waiting[1]!(false);
  assert.deepEqual((await Promise.all(race)).sort(), [200, 503]);
  assert.equal(rows[0]!.status, 'completed');
});

test('a membership event applied late does not undo a newer one, and a payment is still applied', async (t) => {
  const applied: string[] = [];
  let failing = true;
  const { rows, send } = await setup(t, async (event) => { if (failing) throw new Error('store away'); applied.push(String(event.type)); return { fulfilled: true }; });
  const activated = { type: 'membership.activated', data: { id: 'mem_1' } };
  assert.equal(await send('msg_old', activated), 500);
  assert.equal(await send('msg_pay', { type: 'payment.succeeded', data: { id: 'pay_2', membership_id: 'mem_1' } }), 500);
  failing = false;
  await new Promise((next) => setTimeout(next, 5));
  assert.equal(await send('msg_new', { type: 'membership.deactivated', data: { id: 'mem_1' } }), 200);
  assert.equal(await send('msg_old', activated), 200);
  assert.equal(await send('msg_pay', { type: 'payment.succeeded', data: { id: 'pay_2', membership_id: 'mem_1' } }), 200);
  assert.deepEqual(applied, ['membership.deactivated', 'payment.succeeded']);
  assert.ok(rows.every((row) => row.status === 'completed'));
});

test('only events that write a membership name one', () => {
  assert.equal(membershipOf({ type: 'membership.activated', data: { id: 'mem_1' } }), 'mem_1');
  assert.equal(membershipOf({ type: 'payment.failed', data: { id: 'pay_1', membership: { id: 'mem_2' } } }), 'mem_2');
  assert.equal(membershipOf({ type: 'payment.failed', data: { id: 'pay_1' } }), undefined);
  assert.equal(membershipOf({ type: 'payment.succeeded', data: { id: 'pay_1', membership_id: 'mem_1' } }), undefined);
});
