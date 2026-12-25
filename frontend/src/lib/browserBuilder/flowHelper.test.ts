import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { HELPERS, withHelpers } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const flow = new Function(HELPERS['xroga-flow']!.body + 'return { createFlows, memoryFlowStore, sqlFlowStore, browserFlowStore, compareFlowRuns };')() as any;
const until = async (ok: () => unknown) => { for (let i = 0; i < 400 && !(await ok()); i++) await new Promise((done) => setTimeout(done, 5)); assert.ok(await ok(), 'waited too long'); };
const make = (steps: any, more: any = {}) => flow.createFlows({ firstWaitMs: 1, flows: { f: { steps } }, ...more });
const refused = Object.assign(new Error('bad card'), { status: 402 });

test('the helper is written into a build that imports it, for a page and a server', () => {
  for (const file of [{ 'a.js': "import { createFlows } from './xroga-flow.js';" }, { 'server.js': "const { createFlows, sqlFlowStore } = require('./xroga-flow');" }, { 'b.js': "import { makeAll } from './xroga-media.js';" }]) assert.equal(Object.keys(withHelpers(file as unknown as Record<string, string>)).length, 2, JSON.stringify(file));
});

test('steps that need nothing from each other run together, and a circle or an unknown step is refused', async () => {
  const at: string[] = [];
  const step = (name: string, after: string[] = []) => ({ after, run: async () => { at.push('+' + name); await new Promise((done) => setTimeout(done, 10)); at.push('-' + name); return name; } });
  const run = await make({ a: step('a'), b: step('b'), c: step('c', ['a', 'b']) }).start('f', {});
  assert.deepEqual(at.slice(0, 2), ['+a', '+b']);
  assert.equal(at.indexOf('+c'), 4);
  assert.deepEqual([run.status, run.result], ['done', { a: 'a', b: 'b', c: 'c' }]);
  assert.throws(() => make({ a: { after: ['b'], run: () => 1 }, b: { after: ['a'], run: () => 1 } }), /circle: .*a > b > a|circle: .*b > a > b/);
  assert.throws(() => make({ a: { after: ['z'], run: () => 1 } }), /"z", which is not a step/);
});

test('the same id is one run, and other input for it is refused', async () => {
  let ran = 0;
  const flows = make({ a: { run: async () => ++ran } });
  const [one, two] = await Promise.all([flows.start('f', { x: 1, y: 2 }, { id: 'k' }), flows.start('f', { y: 2, x: 1 }, { id: 'k' })]);
  await flows.start('f', { x: 1, y: 2 }, { id: 'k' });
  assert.deepEqual([ran, one.result, two.result], [1, { a: 1 }, { a: 1 }]);
  await assert.rejects(flows.start('f', { x: 9 }, { id: 'k' }), { code: 'FLOW_ID_TAKEN' });
});

test('a busy service is tried again after the wait it names, a refusal is not, and what follows is blocked with the reason', async () => {
  let busy = 0, bad = 0;
  const began = Date.now();
  const run = await make({
    busy: { run: async () => { if (++busy < 3) throw Object.assign(new Error('slow down'), { status: 429, headers: new Headers({ 'retry-after': '0.05' }) }); return 'ok'; } },
    bad: { run: async () => { bad++; throw refused; } }, next: { after: ['bad'], run: async () => 1 }, extra: { optional: true, tries: 1, run: async () => { throw new Error('x'); } }, end: { after: ['busy', 'extra'], run: async () => 'end' },
  }).start('f', {});
  assert.deepEqual([busy, bad, run.status, run.steps.next.status, run.steps.end.out], [3, 1, 'failed', 'blocked', 'end']);
  assert.match(run.steps.next.error, /"bad", which failed/);
  assert.ok(Date.now() - began >= 95);
});

test('running again does only the failed items, on the same items in the same order', async () => {
  const seen: number[] = [], keys = new Set<string>();
  let broken = true, listed = 0;
  const flows = make({ mails: { each: () => { listed++; return [1, 2, 3, 4]; }, limit: 2, run: async ({ item, key }: any) => { seen.push(item); keys.add(key); if (broken && item % 2 === 0) throw refused; return item * 10; } }, sum: { after: ['mails'], run: async ({ out }: any) => out.mails } });
  const first = await flows.start('f', {}, { id: 'r' });
  assert.deepEqual([first.status, first.steps.mails.error, first.steps.sum.status], ['failed', '2 of 4 failed: bad card', 'blocked']);
  broken = false;
  const second = await flows.retry('r');
  assert.deepEqual([second.status, second.result.sum, seen.slice(4).sort(), listed, keys.size], ['done', [10, 20, 30, 40], [2, 4], 1, 4]);
});

test('an approval is good once, only with its token, and a choice skips the other side', async () => {
  let paid = 0;
  const flows = make({
    ask: { wait: ({ input }: any) => ({ question: `Pay ${input.sum}?` }) },
    pay: { after: ['ask'], once: true, when: ({ out }: any) => out.ask.yes, run: async () => ++paid },
    refuse: { after: ['ask'], when: ({ out }: any) => !out.ask.yes, run: async () => 'no' },
    note: { after: ['pay', 'refuse'], join: 'any', run: async ({ out }: any) => out.pay ?? out.refuse },
  });
  const waiting = await flows.start('f', { sum: 5 }, { id: 'p' });
  assert.deepEqual([waiting.status, waiting.steps.ask.asks], ['waiting', { question: 'Pay 5?' }]);
  const token = waiting.steps.ask.token;
  assert.equal(await flows.answer('p', 'ask', { yes: true }, 'guess'), false);
  assert.deepEqual((await Promise.all([1, 2, 3].map(() => flows.answer('p', 'ask', { yes: true }, token)))).filter(Boolean).length, 1);
  await until(async () => (await flows.get('p')).status === 'done');
  const done = await flows.get('p');
  assert.deepEqual([paid, done.steps.refuse.status, done.result.note], [1, 'skipped', 1]);
  assert.equal(await flows.answer('p', 'ask', { yes: true }, token), false);
});

test('a restart carries on from the database, never repeating a payment that was cut off', async () => {
  const db = new DatabaseSync(':memory:'), ran: string[] = [];
  let hang = true;
  const past: { happened?: unknown } = {};
  const steps = { a: { run: async () => { ran.push('a'); return 1; } }, b: { after: ['a'], run: async () => { ran.push('b'); if (hang) await new Promise(() => {}); return 2; } }, pay: { after: ['a'], once: true, check: async () => past.happened, run: async () => { ran.push('pay'); if (hang) await new Promise(() => {}); return 3; } } };
  const worker = () => make(steps, { store: flow.sqlFlowStore(db), leaseMs: 5_000 });
  const first = worker();
  void first.start('f', {}, { id: 'x' });
  await until(() => ran.length === 3);
  hang = false;
  const second = worker();
  assert.deepEqual(await second.resume(), [], 'another worker still has it');
  // The first process ends: it never says again that it is working on the run.
  db.exec("update app_flows set body = json_set(body, '$.until', 0), version = version + 1");
  db.exec("update app_flows set body = json_set(body, '$.version', version)");
  const [run] = await second.resume();
  assert.deepEqual([run.status, run.steps.b.out, run.steps.pay.status, ran], ['unknown', 2, 'unknown', ['a', 'b', 'pay', 'b']]);
  await second.retry('x');
  assert.equal(ran.filter((name) => name === 'pay').length, 1);
  assert.equal((await second.retry('x', { unknown: true })).result.pay, 3);
  past.happened = 'paid before';
  const third = make({ pay: { once: true, check: async () => past.happened, run: async () => { throw new Error('socket hang up'); } } });
  assert.equal((await third.start('f', {})).result.pay, 'paid before', 'a lost answer is looked up');
});

test('cancelling stops the waits and a late result is not taken', async () => {
  let stopped = false, finish: (value: unknown) => void = () => {};
  const flows = make({ a: { run: ({ signal }: any) => { signal.addEventListener('abort', () => { stopped = true; }); return new Promise((done) => { finish = done; }); } }, b: { after: ['a'], run: async () => 1 } });
  const going = flows.start('f', {}, { id: 'c' });
  await until(async () => (await flows.get('c'))?.steps.a?.status === 'running');
  assert.equal(await flows.cancel('c'), true);
  finish('late');
  const run = await going;
  assert.deepEqual([stopped, run.status, run.steps.a.status, run.steps.a.out, run.steps.b.status], [true, 'cancelled', 'cancelled', undefined, 'cancelled']);
});

test('a flow is tried out: held before a step, with sample results, one step alone, and two runs side by side', async () => {
  const ran: string[] = [];
  const flows = make({
    price: { run: async ({ input }: any) => { ran.push('price'); return { total: input.n * 5 }; } },
    check: { after: ['price'], run: async ({ out }: any) => { ran.push('check'); return out.price.total > 20; } },
    pay: { after: ['check'], once: true, undo: async () => { ran.push('refund'); }, run: async ({ out }: any) => { ran.push('pay'); return out.check; } },
  });
  const held = await flows.start('f', { n: 2 }, { id: 'a', stopBefore: ['pay'] });
  assert.deepEqual([held.status, held.steps.pay.status, held.steps.check.out, ran], ['waiting', 'held', false, ['price', 'check']]);
  assert.equal(await flows.go('a', 'price'), false);
  assert.equal((await flows.go('a')).status, 'done');
  assert.equal(await flows.go('a'), false);
  const single = await flows.start('f', { n: 2 }, { id: 's', stopBefore: ['*'] });
  assert.equal(single.steps.price.status, 'held');
  assert.equal((await flows.go('s')).steps.check.status, 'held');
  ran.length = 0;
  const sampled = await flows.start('f', { n: 2 }, { id: 'b', given: { price: { total: 99 } } });
  assert.deepEqual([sampled.status, sampled.result.pay, ran], ['done', true, ['check', 'pay']]);
  const apart = flow.compareFlowRuns(await flows.get('a'), sampled);
  assert.deepEqual([apart.same, apart.first, apart.steps.map((one: any) => one.step), apart.steps[0].changes], [false, 'price', ['price', 'check', 'pay'], [{ at: 'total', was: 10, now: 99 }]]);
  assert.equal(flow.compareFlowRuns(sampled, sampled).same, true);
  assert.deepEqual((await flows.tryStep('f', 'price', { input: { n: 3 } })).result, { total: 15 });
  assert.match((await flows.tryStep('f', 'check', {})).problem, /total/);
  assert.equal((await flows.list()).length, 3, 'trying a step saves nothing');
  await assert.rejects(flows.start('f', {}, { stopBefore: ['pya'] }), /no step "pya"/);
  assert.equal((await flows.undo('b')).status, 'undone');
  assert.equal(await flows.cancel('s'), true);
});
