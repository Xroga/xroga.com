import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

type Row = Record<string, unknown>;
const user = '11111111-1111-4111-8111-111111111111';
const db: Record<string, Row[]> = { business_automation_rules: [], business_automation_events: [] };
let nextId = 0;
/** The few query steps the task runner uses, over plain arrays. */
function table(name: string) {
  const rows = db[name]!, tests: Array<(row: Row) => boolean> = [];
  const hits = () => rows.filter((row) => tests.every((one) => one(row)));
  let work: () => Row[] = hits, limit = Infinity;
  const run = () => ({ data: work().slice(0, limit).map((row) => structuredClone(row)), error: null });
  const only = (test: (row: Row) => boolean) => { tests.push(test); return query; };
  const query: Record<string, unknown> = {
    select: () => query, order: () => query, like: () => query, limit: (n: number) => { limit = n; return query; },
    eq: (key: string, value: unknown) => only((row) => row[key] === value), in: (key: string, values: unknown[]) => only((row) => values.includes(row[key])),
    contains: (key: string, wanted: { triggers: string[] }) => only((row) => wanted.triggers.every((id) => ((row[key] as { triggers?: string[] })?.triggers ?? []).includes(id))),
    gt: (key: string, value: string) => only((row) => String(row[key]) > value), lt: (key: string, value: string) => only((row) => String(row[key]) < value),
    lte: (key: string, value: string) => only((row) => String(row[key]) <= value), not: (key: string) => only((row) => row[key] != null),
    insert: (row: Row) => { work = () => { const made = { id: `row-${++nextId}`, created_at: new Date().toISOString(), last_run_at: null, ...structuredClone(row) }; rows.push(made); return [made]; }; return query; },
    update: (change: Row) => { work = () => { const hit = hits(); hit.forEach((row) => Object.assign(row, structuredClone(change))); return hit; }; return query; },
    delete: () => { work = () => { const hit = hits(); db[name] = rows.filter((row) => !hit.includes(row)); return hit; }; return query; },
    single: async () => ({ data: run().data[0] ?? null, error: null }), maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (done: (value: unknown) => unknown) => Promise.resolve(run()).then(done),
  };
  return query;
}

let orders: Row[] = [], decision: Row = {}, model = 0, broken = false, acted: Array<Record<string, string>> = [], told: string[] = [], judged = '';
const fixedReads: unknown[] = [];
mock.module('../../config/supabase.js', { namedExports: { getSupabaseAdmin: () => ({ from: table }) } });
mock.module('../../ai/subAgentService.js', { namedExports: {
  searchesFor: async () => '',
  ask: async (_scope: unknown, system: string, text: string) => {
    model++;
    if (system.startsWith('You manage')) return JSON.stringify(decision);
    if (system.startsWith('A person set up')) return '{"slug":"SHOPIFY_NEW_ORDER","config":{}}';
    judged = text;
    if (broken) throw new Error('model down');
    const ids = [...text.matchAll(/"id":(\d+),"total":(\d+)/g)].filter(([, , total]) => Number(total) > 100);
    return JSON.stringify({ things: ids.map(([, id]) => ({ message: `Order ${id}`, fields: { order: id } })) });
  } } });
mock.module('./businessRead.js', { namedExports: { readBusinessData: async (input: { fixedSelection?: unknown }) => {
  fixedReads.push(input.fixedSelection);
  return { status: 'success', toolkit: 'shopify', toolSlug: 'SHOPIFY_GET_ORDERS', arguments: { limit: 25 }, evidenceText: JSON.stringify({ orders }), data: { orders } };
} } });
mock.module('./scheduledActions.js', { namedExports: {
  fieldsIn: (value: unknown) => [...JSON.stringify(value).matchAll(/\{\{(\w+)\}\}/g)].map(([, name]) => name), parseAction: (value: string) => JSON.parse(value) as unknown,
  prepareScheduledAction: async (_context: unknown, request: string) => ({ action: { request, app: 'googlesheets', toolSlug: 'ADD_ROW', arguments: { values: '{{order}}' }, summary: 'Add a row' }, asks: false }),
  runScheduledAction: async (_context: unknown, _action: unknown, fields: Record<string, string>) => { acted.push(fields); return { done: true, note: 'Done: Add a row' }; } } });
mock.module('../notificationService.js', { namedExports: { pushNotification: async (_context: unknown, note: { message: string }) => { told.push(note.message); } } });

const removed: string[] = [], offered: unknown[] = [];
mock.module('./composioClient.js', { namedExports: { connectWords: () => '', isComposioConfigured: () => true, composioControlSource: () => 'source',
  listComposioTriggerTypes: async () => ({ items: [{ slug: 'SHOPIFY_NEW_ORDER', name: 'New order', config: { type: 'object', properties: { shop: { type: 'string' } } } }] }),
  resolveComposioTriggerTarget: async () => ({ toolkit: 'shopify', triggerSlug: 'SHOPIFY_NEW_ORDER', connectedAccountId: 'ca_1' }),
  upsertComposioTriggerForUser: async () => 'ti_1', removeComposioTriggerForUser: async (_context: unknown, id: string) => { removed.push(id); } } });
mock.module('./composioControl.js', { namedExports: { requireComposioControl: () => ({ check: async () => {} }),
  prepareComposioControl: async (...input: unknown[]) => { offered.push(input); return { needsConfirmation: true, reviewUrl: '/dashboard/actions/confirm/one' }; } } });

const order = (id: number, total: number) => ({ id, total });
async function start() {
  const { handleScheduleMessage, processDueScheduledTasks } = await import('./scheduledPrompts.js');
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const context = createTenantContext({ userId: user, via: 'persisted_owner' });
  const due = async () => {
    for (const row of db.business_automation_rules!) row.next_run_at = new Date(Date.now() - 1_000 - ++nextId).toISOString();
    model = 0; acted = []; told = [];
    await processDueScheduledTasks();
  };
  return { due, say: (message: string) => handleScheduleMessage(context, { message }) };
}

test('a task that waits for new orders acts once for each, and costs no model call when there are none', async () => {
  const { due, say } = await start();
  orders = [order(1, 500), order(2, 50)];
  decision = { action: 'create', task: 'Add a row for every new order above 100', name: 'Big orders', new: true, condition: 'the order is above 100', reply: 'Set.',
    // How a source is read and what was seen are never taken from the model.
    sources: [{ kind: 'app', value: 'Get the 25 newest orders of Shopify', read: { toolSlug: 'SHOPIFY_DELETE', arguments: {} } }, { kind: 'new', value: '{"x":1}' }], do: ['Append {{order}} to the sheet'], repeat: { kind: 'every', minutes: 15 } };
  const made = await say('every new big order into my sheet');
  assert.equal(made.changed, 'created', made.reply);
  assert.equal(fixedReads[0], undefined);

  await due();
  assert.equal(model, 0); assert.deepEqual(acted, []); assert.deepEqual(told, []);
  assert.deepEqual(fixedReads.at(-1), { toolSlug: 'SHOPIFY_GET_ORDERS', arguments: { limit: 25 } });

  orders = [order(5, 900), order(4, 20), order(3, 700), ...orders];
  await due();
  assert.equal(model, 1); assert.deepEqual(acted, [{ order: '5' }, { order: '3' }]); assert.equal(told.length, 1);
  // It is told what it writes itself, so its own entries never set it off again.
  assert.match(judged, /This task itself does this for each new thing: Append \{\{order\}\} to the sheet.*never a new thing/);

  await due();
  assert.equal(model, 0); assert.deepEqual(acted, []); assert.deepEqual(told, []);
});

test('a new order met while the model is down is handled at the next check', async () => {
  const { due } = await start();
  orders = [order(7, 800), ...orders];
  broken = true; await due(); assert.deepEqual(acted, []);
  broken = false; await due(); assert.deepEqual(acted, [{ order: '7' }]);
});

test('a check that is still working is not met by the next one', async () => {
  const { due } = await start();
  orders = [order(9, 999), ...orders];
  const busy: Row = { id: 'busy', rule_id: db.business_automation_rules![0]!.id, user_id: user, event_key: 'prompt:busy', status: 'started', created_at: new Date().toISOString() };
  db.business_automation_events!.push(busy);
  await due(); assert.deepEqual(acted, []);
  busy.status = 'finished';
  await due(); assert.deepEqual(acted, [{ order: '9' }]);
});

test('an app event wakes the task at once, only after the person turned it on, and removing the task ends it', async () => {
  const { say } = await start();
  const { attachTaskTrigger, wakeTasks } = await import('./taskTriggers.js');
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const context = createTenantContext({ userId: user, via: 'persisted_owner' });
  process.env.COMPOSIO_WEBHOOK_SECRET = 'synthetic-hook';
  db.business_automation_rules = [];
  const made = await say('tell me about every new big order');
  assert.match(made.reply, /\[turn on instant alerts\]\(\/dashboard\/actions\/confirm\/one\)/);
  assert.equal(offered.length, 1);
  assert.equal(await wakeTasks(user, 'ti_1'), 0);

  const row = db.business_automation_rules![0]!, later = String(row.next_run_at);
  await attachTaskTrigger(user, { taskId: String(row.id), schedule: { kind: 'trigger', toolkit: 'shopify', triggerSlug: 'SHOPIFY_NEW_ORDER', triggerConfig: {} } }, context, {} as never);
  assert.equal(await wakeTasks('22222222-2222-4222-8222-222222222222', 'ti_1'), 0);
  assert.equal(row.next_run_at, later);
  assert.equal(await wakeTasks(user, 'ti_1'), 1);
  assert.ok(String(row.next_run_at) < later);

  decision = { action: 'remove', all: true };
  await say('stop it');
  assert.deepEqual(removed, ['ti_1']);
  delete process.env.COMPOSIO_WEBHOOK_SECRET;
});
