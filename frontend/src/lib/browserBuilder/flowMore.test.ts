import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { HELPERS } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const flow = new Function(HELPERS['xroga-flow']!.body + 'return { createFlows, memoryFlowStore, sqlFlowStore, createSchedules, nextTime, checkDrawing, flowFromDrawing, fillIn };')() as any;
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
const make = (steps: any, more: any = {}, own: any = {}) => flow.createFlows({ firstWaitMs: 1, flows: { f: { steps, ...own } }, ...more });
const refused = Object.assign(new Error('refused'), { status: 402 });

test('what was done is taken back from the last to the first, and done anew under a new key', async () => {
  const log: string[] = [];
  let broken = true;
  const steps = {
    room: { run: async ({ key }: any) => { log.push('room ' + key); return 'r'; }, undo: async ({ result, key }: any) => { log.push('undo ' + result + ' ' + key); } },
    seats: { after: ['room'], each: () => ['a', 'b'], by: (one: string) => one, limit: 1, run: async ({ item }: any) => { log.push('seat ' + item); return item; }, undo: async ({ item }: any) => { log.push('undo seat ' + item); } },
    pay: { after: ['seats'], once: true, run: async () => { if (broken) throw refused; return 'paid'; } },
  };
  const flows = make(steps, {}, { undoOnFail: true });
  const run = await flows.start('f', {}, { id: 'k' });
  assert.equal(run.status, 'undone');
  assert.deepEqual(log, ['room k:room', 'seat a', 'seat b', 'undo seat b', 'undo seat a', 'undo r k:room:undo']);
  broken = false; log.length = 0;
  const again = await flows.retry('k');
  assert.deepEqual([again.status, log], ['done', ['room k:room:again1', 'seat a', 'seat b']]);
  assert.equal((await flows.undo('k')).status, 'undone');
});

test('a step that cannot be taken back is said, and the others still are', async () => {
  const flows = make({
    a: { run: () => 1, undo: () => { /* fine */ } },
    b: { after: ['a'], run: () => 2, undo: () => { throw refused; } },
    c: { after: ['b'], run: () => { throw refused; } },
  }, {}, { undoOnFail: true });
  const run = await flows.start('f', {});
  assert.deepEqual([run.status, run.steps.a.status, run.steps.b.status, run.steps.b.undoError], ['unknown', 'undone', 'done', 'refused']);
});

test('a shared limit holds across runs, the urgent goes first, and other work passes by', async () => {
  let now = 0, most = 0;
  const order: string[] = [];
  const flows = flow.createFlows({ pools: { gpu: 1 }, flows: {
    slow: { steps: { draw: { pool: 'gpu', run: async ({ input }: any) => { most = Math.max(most, ++now); order.push(input.n); await rest(8); now--; } } } },
    urgent: { steps: { draw: { pool: 'gpu', first: 5, run: async () => { most = Math.max(most, ++now); order.push('urgent'); await rest(2); now--; } } } },
    free: { steps: { note: { run: async () => { order.push('free'); } } } },
  } });
  await Promise.all([flows.start('slow', { n: '1' }), rest(2).then(() => flows.start('slow', { n: '2' })), rest(3).then(() => flows.start('urgent', {})), rest(3).then(() => flows.start('free', {}))]);
  assert.equal(most, 1);
  assert.deepEqual(order, ['1', 'free', 'urgent', '2']);
});

test('one that is cancelled while it waits for a place leaves the line, and a failing step gives its place back once', async () => {
  const flows = flow.createFlows({ firstWaitMs: 1, pools: { gpu: 1 }, flows: { f: { steps: { a: { pool: 'gpu', tries: 2, run: async ({ input }: any) => { await rest(5); if (input.bad) throw Object.assign(new Error('x'), { status: 503 }); return input.n; } } } } } });
  const one = flows.start('f', { n: 1 }, { id: 'one' }), two = flows.start('f', { n: 2 }, { id: 'two' });
  await rest(2);
  await flows.cancel('two');
  assert.deepEqual([(await one).status, (await two).status], ['done', 'cancelled']);
  assert.equal((await flows.start('f', { bad: true })).status, 'failed');
  let now = 0, most = 0;
  flows.add('g', { steps: { a: { pool: 'gpu', run: async () => { most = Math.max(most, ++now); await rest(2); now--; } } } });
  await Promise.all([1, 2, 3].map(() => flows.start('g', {})));
  assert.equal(most, 1);
});

test('a result that does not pass its check is asked for again, and nothing starts on a bad one', async () => {
  let turn = 0, after = 0;
  const good = await make({ a: { run: () => ++turn, expect: ({ result }: any) => result > 1 || 'too small' }, b: { after: ['a'], run: () => { after++; } } }).start('f', {});
  assert.deepEqual([good.status, good.steps.a.out, after], ['done', 2, 1]);
  const bad = await make({ a: { run: () => 0, expect: () => 'too small' }, b: { after: ['a'], run: () => { after++; } } }).start('f', {});
  assert.deepEqual([bad.status, bad.steps.a.error, bad.steps.b.status, after], ['failed', 'too small', 'blocked', 1]);
  assert.throws(() => make({ a: { once: true, run: () => 0, expect: () => true } }), /happens once/);
});

test('a step goes round until it is finished, and stops when it gets nowhere or has had its rounds', async () => {
  const seen: any[] = [];
  const done = await make({ a: { until: ({ result }: any) => result.length >= 3, run: ({ last, round, key }: any) => { seen.push([round, key]); return [...(last ?? []), round]; } } }).start('f', {}, { id: 'k' });
  assert.deepEqual([done.status, done.steps.a.out, seen], ['done', [1, 2, 3], [[1, 'k:a:r1'], [2, 'k:a:r2'], [3, 'k:a:r3']]]);
  let ran = 0;
  const stuck = await make({ a: { until: () => false, run: () => { ran++; return 'same'; } } }).start('f', {});
  assert.deepEqual([stuck.status, ran], ['failed', 2]);
  assert.match(stuck.steps.a.error, /stopped getting anywhere/);
  let count = 0;
  const flows = make({ a: { rounds: 4, until: ({ result }: any) => result >= 6, run: () => ++count } });
  const spent = await flows.start('f', {}, { id: 's' });
  assert.deepEqual([spent.status, count, spent.steps.a.error], ['failed', 4, 'It was not finished after 4 rounds']);
  assert.deepEqual([(await flows.retry('s')).status, count], ['done', 6]);
});

test('a flow inside a flow waits for its person, and its end carries the outer one on', async () => {
  const store = flow.memoryFlowStore();
  let asked = 0;
  const flows = { outer: { steps: { price: { run: () => 5 }, agree: { after: ['price'], flow: 'inner', with: ({ out }: any) => ({ price: out.price }) }, end: { after: ['agree'], run: ({ out }: any) => out.agree.ask.yes } } }, inner: { steps: { ask: { wait: ({ input }: any) => { asked++; return 'Pay ' + input.price + '?'; } } } } };
  const first = flow.createFlows({ store, flows });
  const run = await first.start('outer', {}, { id: 'o' });
  assert.deepEqual([run.status, run.steps.agree.child], ['waiting', 'o/agree']);
  const inner = await first.get('o/agree');
  // Another server answers.
  const second = flow.createFlows({ store, flows });
  assert.equal(await second.answer('o/agree', 'ask', { yes: 'sure' }, inner.steps.ask.token), true);
  for (let i = 0; i < 200 && (await second.get('o')).status !== 'done'; i++) await rest(5);
  assert.deepEqual([(await second.get('o')).result.end, asked], ['sure', 1]);
});

test('a failed inner flow is retried from the outer one, and what it did is taken back with it', async () => {
  let broken = true, once = 0; const back: string[] = [];
  const flows = flow.createFlows({ flows: {
    outer: { steps: { in: { flow: 'inner' }, last: { after: ['in'], run: () => 'end' } } },
    inner: { steps: { a: { run: () => ++once, undo: () => { back.push('a'); } }, b: { after: ['a'], run: () => { if (broken) throw refused; return 'b'; } } } },
  } });
  const run = await flows.start('outer', {}, { id: 'o' });
  assert.deepEqual([run.status, /is failed/.test(run.steps.in.error)], ['failed', true]);
  broken = false;
  assert.deepEqual([(await flows.retry('o')).result.last, once], ['end', 1]);
  assert.deepEqual([(await flows.undo('o')).status, back], ['undone', ['a']]);
});

test('work that takes the app down is not started again for ever', async () => {
  const store = flow.memoryFlowStore();
  let started = 0;
  for (let life = 0; life < 8; life++) {
    let clock = Date.now() + life * 100_000;
    const flows = flow.createFlows({ store, now: () => clock++, flows: { f: { steps: { a: { run: () => { started++; return new Promise(() => { /* the app dies here */ }); } } } } } });
    if (life) void flows.resume(); else void flows.start('f', {}, { id: 'k' });
    await rest(10);
  }
  const run = await store.load('k');
  assert.deepEqual([started, run.status, run.steps.a.status], [5, 'failed', 'failed']);
  assert.match(run.steps.a.error, /cut off 5 times/);
});

test('40 questions with room for 3: never more than 3 at once, and only the failed one runs again, named after itself', async () => {
  let now = 0, most = 0, broken = true; const keys: string[] = [];
  const people = Array.from({ length: 40 }, (_, i) => ({ id: 'q' + (39 - i) }));
  const flows = make({ ask: { each: ({ input }: any) => input, by: (one: any) => one.id, limit: 3, run: async ({ item, key }: any) => { most = Math.max(most, ++now); keys.push(key); await rest(1); now--; if (item.id === 'q17' && broken) throw refused; return item.id; } } });
  const run = await flows.start('f', people, { id: 'k' });
  assert.deepEqual([most, keys.length, run.steps.ask.error], [3, 40, '1 of 40 failed: refused']);
  broken = false; keys.length = 0;
  const again = await flows.retry('k');
  assert.deepEqual([again.status, keys, again.steps.ask.out[22]], ['done', ['k:ask:q17'], 'q17']);
  assert.match((await make({ ask: { each: () => [1, 1], by: String, run: () => 1 } }).start('f', {})).steps.ask.error, /both called "1"/);
});

const at = (cron: string, from: string, zone?: string) => { const t = flow.nextTime(cron, Date.parse(from), zone); return t === null ? null : new Date(t).toISOString(); };
test('a time plan is read on the clock of its place', () => {
  assert.equal(at('30 7 * * mon-fri', '2026-12-25T03:00:00Z', 'Asia/Karachi'), '2026-12-28T02:30:00.000Z');
  assert.equal(at('*/15 * * * *', '2026-01-01T00:07:30Z'), '2026-01-01T00:15:00.000Z');
  assert.equal(at('0 0 29 2 *', '2026-03-01T00:00:00Z'), '2028-02-29T00:00:00.000Z');
  assert.equal(at('0 12 13 * fri', '2026-02-01T00:00:00Z'), '2026-02-06T12:00:00.000Z');
  assert.equal(at('0 0 30 2 *', '2026-01-01T00:00:00Z'), null);
  assert.equal(at('0 9 * * 7', '2026-12-23T00:00:00Z'), '2026-12-27T09:00:00.000Z');
  // The clocks go forward: 02:30 does not exist that day, and it still runs, once.
  assert.equal(at('30 2 * * *', '2026-03-08T00:00:00-05:00', 'America/New_York'), '2026-03-08T07:00:00.000Z');
  assert.equal(at('30 2 * * *', '2026-03-08T07:00:00Z', 'America/New_York'), '2026-03-09T06:30:00.000Z');
  // They go back: 01:30 comes twice, and it runs the first time only. Every hour means every hour.
  assert.equal(at('30 1 * * *', '2026-11-01T00:00:00-04:00', 'America/New_York'), '2026-11-01T05:30:00.000Z');
  assert.equal(at('30 1 * * *', '2026-11-01T05:30:00Z', 'America/New_York'), '2026-11-02T06:30:00.000Z');
  assert.equal(at('30 * * * *', '2026-11-01T05:30:00Z', 'America/New_York'), '2026-11-01T06:30:00.000Z');
  assert.equal(at('0 0 * * *', '2026-04-23T12:00:00Z', 'Africa/Cairo'), '2026-04-23T22:00:00.000Z');
  for (const bad of ['* * * *', '61 * * * *', '5-1 * * * *', '0 0 * foo *', '*/0 * * * *']) assert.throws(() => flow.nextTime(bad, 0), /time plan/);
});

test('two servers start each planned time once, one at a time, and a stop does not lose the last', async () => {
  const store = flow.memoryFlowStore();
  let clock = Date.parse('2026-01-01T00:00:30Z'), hold: Promise<void> | undefined;
  const ran: string[] = [];
  const flows = () => flow.createFlows({ store, now: () => clock, flows: { f: { steps: { a: { run: async ({ input }: any) => { ran.push(input.at); await hold; } } } } } });
  const server = (plan: any = {}) => flow.createSchedules(flows(), store, { p: { flow: 'f', cron: '* * * * *', input: ({ at: day }: any) => ({ at: day }), ...plan } }, { now: () => clock });
  const [a, b] = [server(), server()];
  await a.tick();
  clock += 60_000;
  await Promise.all([(await Promise.all([a.tick(), b.tick()])).map((one: any) => one.over)].flat());
  assert.deepEqual(ran, ['2026-01-01T00:01:00.000Z']);
  // Nothing ran for ten minutes: the last of them is made good, not all ten.
  clock += 600_000; await (await a.tick()).over;
  assert.deepEqual(ran.slice(1), ['2026-01-01T00:11:00.000Z']);
  // A run that is still going is not joined by another.
  let go = () => { /* set below */ }; hold = new Promise((done) => { go = done; });
  clock += 60_000; const long = await a.tick(); clock += 60_000;
  assert.deepEqual((await a.tick()).started, []);
  go(); await long.over; hold = undefined;
  assert.deepEqual([ran.length, (await a.list())[0].skipped], [3, 1]);
  const queued = server({ overlap: 'queue' }); hold = new Promise((done) => { go = done; });
  clock += 60_000; const next = await queued.tick(); clock += 60_000; await queued.tick(); go(); await next.over; hold = undefined; clock += 1000;
  assert.deepEqual((await queued.tick()).started, ['p@2026-01-01T00:15:00.000Z']);
});

test('a schedule that keeps failing waits for a person', async () => {
  const store = flow.memoryFlowStore(); let clock = 60_000, ran = 0;
  const flows = flow.createFlows({ store, now: () => clock, flows: { f: { steps: { a: { run: () => { ran++; throw refused; } } } } } });
  const plans = flow.createSchedules(flows, store, { p: { flow: 'f', every: 60_000, pauseAfter: 2 } }, { now: () => clock });
  for (let i = 0; i < 6; i++) { await (await plans.tick()).over; clock += 60_000; }
  assert.deepEqual([ran, (await plans.list())[0].paused], [2, '2 runs in a row did not finish']);
  await plans.go('p'); clock += 60_000; await (await plans.tick()).over;
  assert.equal(ran, 3);
});

test('results go into fields with their type, only what is there, and never as code', () => {
  const scope = { input: { name: 'Ada {{x}}', n: 3, list: [{ a: 1 }] }, 'node-1': { ok: true } };
  assert.deepEqual(flow.fillIn({ a: '{{input.n}}', b: 'Hi {{ input.name }}!', c: ['{{input.list[0].a}}', '{{node-1.ok}}'], d: '{{input.list}}' }, scope), { a: 3, b: 'Hi Ada {{x}}!', c: [1, true], d: [{ a: 1 }] });
  for (const bad of ['{{input.gone}}', '{{input.constructor}}', '{{input.n.__proto__}}', '{{input.n + 1}}', '{{nobody.a}}']) assert.throws(() => flow.fillIn(bad, scope), /is not there/, bad);
});

const kinds = {
  price: { needs: ['total'], run: async ({ with: w }: any) => ({ total: w.total }) },
  choose: { choice: true, run: async ({ with: w }: any) => (w.total > 100 ? 'big' : 'small') },
  mail: { needs: ['to'], run: async ({ with: w }: any) => w.to + ': ' + w.text },
};
const node = (id: string, type: string, data: any = {}) => ({ id, type, data });
test('a drawn flow follows the chosen line only, joins again, and goes over a list', async () => {
  const drawing = { nodes: [node('p', 'price', { with: { total: '{{input.total}}' } }), node('c', 'choose', { with: { total: '{{p.total}}' } }), node('big', 'mail', { with: { to: 'boss', text: 'sum {{p.total}}' } }), node('small', 'mail', { with: { to: 'team', text: 'ok' } }), node('end', 'mail', { each: '{{input.people}}', with: { to: '{{item.name}}', text: 'done' } })],
    edges: [{ source: 'p', target: 'c' }, { source: 'c', target: 'big', sourceHandle: 'big' }, { source: 'c', target: 'small', sourceHandle: 'small' }, { source: 'big', target: 'end' }, { source: 'small', target: 'end' }] };
  assert.deepEqual(flow.checkDrawing(drawing, kinds), []);
  const flows = flow.createFlows({});
  flows.add('d@1', flow.flowFromDrawing(drawing, kinds));
  const run = await flows.start('d@1', { total: 150, people: [{ name: 'Ada' }, { name: 'Bo' }] });
  assert.deepEqual([run.status, run.steps.small.status, run.result.big, run.result.end], ['done', 'skipped', 'boss: sum 150', ['Ada: done', 'Bo: done']]);
});

test('a drawing that cannot run says what is wrong on which step', () => {
  const wrong = flow.checkDrawing({ nodes: [node('a', 'mail', { with: { to: '{{b.x}}' } }), node('b', 'nothing'), node('c', 'mail', { with: { to: '' } }), node('d', 'choose', { with: { t: '{{item.x}} {{gone.y}}' } }), node('constructor', 'mail')],
    edges: [{ source: 'a', target: 'c' }, { source: 'c', target: 'a' }, { source: 'd', target: 'c' }, { source: 'a', target: 'zz' }] }, kinds);
  const all = wrong.map((one: any) => one.node + ' ' + one.message).join('\n');
  for (const said of [/a "b" is used here, but no line/, /b There is no step of the type "nothing"/, /c "to" is empty/, /round in a circle/, /d \{\{item\}\} is used/, /d Nothing is called "gone"/, /d A line from a choice/, /a A line goes to a step that is not there/, /constructor This step needs another id/]) assert.match(all, said);
  assert.throws(() => flow.flowFromDrawing({ nodes: [], edges: [] }, kinds), /empty/);
});

test('undo, rounds and inner flows also hold in a database', async () => {
  const file = new DatabaseSync(':memory:'), store = flow.sqlFlowStore(file);
  const flows = flow.createFlows({ store, flows: { o: { undoOnFail: true, steps: { i: { flow: 'i' }, bad: { after: ['i'], run: () => { throw refused; } } } }, i: { steps: { a: { until: ({ round }: any) => round === 2, run: ({ round }: any) => round, undo: () => { /* fine */ } } } } } });
  const run = await flows.start('o', {}, { id: 'k' });
  assert.deepEqual([run.status, (await flows.get('k/i')).status, (await flows.list()).length], ['undone', 'undone', 0]);
});

test('a step left beside the drawing is named and not run', () => {
  const { checkDrawing } = new Function(HELPERS['xroga-flow']!.body + 'return { checkDrawing };')();
  const kinds = { say: { run: async () => 1 } }, node = (id: string) => ({ id, type: 'say', data: {} });
  assert.deepEqual(checkDrawing({ nodes: ['a', 'b', 'stray'].map(node), edges: [{ source: 'a', target: 'b' }] }, kinds), [{ node: 'stray', message: 'No line leads to or from this step' }]);
  assert.deepEqual(checkDrawing({ nodes: [node('a')], edges: [] }, kinds), []);
});

const watching = (plan: any, more: any = {}) => {
  const store = more.store ?? flow.memoryFlowStore(), done: any[] = [], late: any[] = [], time = { now: Date.UTC(2026, 0, 1) };
  const flows = flow.createFlows({ firstWaitMs: 1, store, now: () => time.now, flows: { f: { steps: { a: { run: async ({ input }: any) => { done.push(input.id ?? input); await more.work?.(input); } } } }, warn: { steps: { a: { run: async ({ input }: any) => { late.push(input); } } } } } });
  const plans = flow.createSchedules(flows, store, { p: { flow: 'f', every: 60_000, ...plan } }, { now: () => time.now });
  return { store, done, late, time, flows, plans, step: async (ms = 60_000) => { time.now += ms; const tick = await plans.tick(); if (!more.loose) await tick.over; return tick.started; } };
};

test('new items at a service start one run each, whatever is deleted there, fails or is shown again', async () => {
  let shown: any[] = [{ id: 1 }, { id: 2 }], broken = false; const asked: any[] = [];
  const w = watching({ look: async ({ since }: any) => { asked.push(since); if (broken) throw new Error('down'); return { items: shown, since: shown.length }; } });
  await w.step(0);
  assert.deepEqual(w.done, [], 'what was there before is only noted');
  shown = [{ id: 3 }, { id: 1 }]; assert.deepEqual(await w.step(), ['p@3']);
  shown = [{ id: 2 }, { id: 1 }]; await w.step();
  assert.deepEqual(w.done, [3], 'the last item being deleted does not bring the others back');
  broken = true; shown = [{ id: 4 }, { id: 4 }]; await w.step();
  assert.equal((await w.plans.list())[0].error, 'down');
  broken = false; await w.step(); assert.deepEqual(w.done, [3], 'after a failure it waits longer');
  await w.step(); assert.deepEqual(w.done, [3, 4]);
  assert.deepEqual(asked, [undefined, 2, 2, 2, 2]);
  assert.equal((await w.plans.list())[0].error, undefined);
});

test('two servers that see the same new item do its work once, and one that fails to start it keeps its place', async () => {
  const store = flow.memoryFlowStore(); let shown: any[] = [];
  const look = async () => ({ items: shown, since: shown.length });
  const one = watching({ look }, { store }), two = watching({ look }, { store });
  await one.step(0); shown = [{ id: 'x' }];
  await Promise.all([one.step(), two.step(60_000)]);
  assert.equal(one.done.length + two.done.length, 1);
  let bad = true; const w = watching({ first: 'all', look: async () => [{ id: 'a' }, { id: 'b' }], input: ({ item }: any) => { if (item.id === 'b' && bad) throw new Error('no'); return item; } });
  await w.step(0); bad = false; await w.step(); await w.step();
  assert.deepEqual(w.done, ['a', 'b']);
});

test('a look that never answers ends, and does not hold up a planned start', async () => {
  const store = flow.memoryFlowStore(), ran: string[] = [], at = { now: Date.UTC(2026, 0, 1) }; let aborted = false;
  const flows = flow.createFlows({ store, now: () => at.now, flows: { f: { steps: { a: { run: async ({ input }: any) => { ran.push(input); } } } } } });
  const plans = flow.createSchedules(flows, store, { slow: { flow: 'f', every: 1000, patience: 80, look: ({ signal }: any) => new Promise(() => signal.addEventListener('abort', () => { aborted = true; })) }, clock: { flow: 'f', every: 1000, input: 'clock' } }, { now: () => at.now });
  await plans.tick(); at.now += 5000;
  const tick = plans.tick(); await rest(30); assert.deepEqual(ran, ['clock']); await tick;
  assert.equal(aborted, true);
});

test('what is late is told once, by a flow of its own', async () => {
  let go = () => {}; const held = new Promise<void>((done) => { go = done; });
  const w = watching({ input: { id: 'slow' }, overlap: 'all', within: 90_000, late: 'warn' }, { loose: true, work: () => held });
  await w.step(0); await w.step(); await w.step(); await rest(5); assert.equal(w.late.length, 0);
  await w.step(); await w.step(1000); await rest(5);
  assert.deepEqual(w.late.map((one) => one.run), ['p@2026-01-01T00:01:00.000Z']);
  go(); await rest(5); await w.step(200_000); await rest(5); assert.equal(w.late.length, 1, 'one that ended is not late');
  const quiet = watching({ look: async () => [], within: 120_000, late: 'warn' });
  for (let i = 0; i < 6; i++) await quiet.step();
  assert.equal(quiet.late.length, 1); assert.match(quiet.late[0].run, /^nothing since/);
  assert.throws(() => watching({ within: 5 }), /needs both/);
});

test('a past period is run once per planned time, never a future one, and failed ones only when asked', async () => {
  let bad = true, busy = 0, most = 0;
  const w = watching({ input: ({ at }: any) => ({ id: at.slice(14, 16) }) }, { work: async (input: any) => { busy++; most = Math.max(most, busy); await rest(3); busy--; if (input.id === '03' && bad) throw Object.assign(new Error('no'), { retry: false }); } });
  w.time.now += 5 * 60_000;
  const from = '2026-01-01T00:01:00Z', to = '2026-01-02T00:00:00Z';
  assert.equal(w.plans.times('p', from, to).length, 5);
  const first = await w.plans.past('p', from, to, { together: 2 });
  assert.deepEqual([first.map((one: any) => one.status).join(), most], ['done,done,failed,done,done', 2]);
  bad = false; w.done.length = 0;
  assert.equal((await w.plans.past('p', from, to)).filter((one: any) => one.ran).length, 0);
  assert.deepEqual((await w.plans.past('p', from, to, { failed: true })).map((one: any) => one.status).join(), 'done,done,done,done,done');
  assert.deepEqual(w.done, ['03']);
  assert.throws(() => w.plans.times('p', to, from), /later end/);
});
