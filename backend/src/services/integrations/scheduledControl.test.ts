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


let decision: Row = {}, told: string[] = [];
mock.module('../../config/supabase.js', { namedExports: { getSupabaseAdmin: () => ({ from: table }) } });
mock.module('../../ai/subAgentService.js', { namedExports: { searchesFor: async () => '', ask: async (_scope: unknown, system: string) => system.startsWith('You manage') ? JSON.stringify(decision) : 'The report.' } });
mock.module('./businessRead.js', { namedExports: { readBusinessData: async () => { throw new Error('no app here'); } } });
mock.module('./scheduledActions.js', { namedExports: { fieldsIn: () => [], parseAction: () => null, prepareScheduledAction: async () => ({ problem: 'no' }), runScheduledAction: async () => ({ done: false, note: 'no' }) } });
mock.module('../notificationService.js', { namedExports: { pushNotification: async (_context: unknown, note: { message: string }) => { told.push(note.message); } } });
mock.module('./composioClient.js', { namedExports: { connectWords: () => '' } });
mock.module('./taskTriggers.js', { namedExports: { triggersOf: () => [], dropUnusedTriggers: async () => undefined, offerInstantAlert: async () => undefined } });

const other = '22222222-2222-4222-8222-222222222222';

test('a task can be paused, resumed, changed and run by its owner only, and keeps its history', async () => {
  const schedules = await import('./scheduledPrompts.js');
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const mine = createTenantContext({ userId: user, via: 'persisted_owner' }), theirs = createTenantContext({ userId: other, via: 'persisted_owner' });
  const row = () => db.business_automation_rules![0]!;
  const made = await schedules.createScheduledTask(mine, { task: 'Write the weekly report', repeat: { kind: 'daily', time: '09:00', days: [1] }, timezone: 'Europe/London' });
  const id = made.id;

  // Someone else cannot see or touch it.
  assert.deepEqual(await schedules.scheduleBoard(theirs), []);
  for (const attempt of [() => schedules.setScheduledTaskPaused(theirs, id, true), () => schedules.editScheduledTask(theirs, id, { name: 'Taken over' }), () => schedules.runScheduledTaskNow(theirs, id)]) {
    await assert.rejects(attempt, /no longer there/);
  }
  assert.equal(await schedules.removeScheduledTasks(theirs, [id]), 0);

  // Paused: not due, and the chat still knows it.
  await schedules.setScheduledTaskPaused(mine, id, true);
  row().next_run_at = new Date(Date.now() - 60_000).toISOString();
  await schedules.processDueScheduledTasks();
  assert.equal(db.business_automation_events!.length, 0);
  assert.equal((await schedules.listScheduledTasks(mine))[0]!.paused, true);

  // A new time while paused stays paused; resuming counts from now and runs nothing that was missed.
  await schedules.editScheduledTask(mine, id, { repeat: { kind: 'daily', time: '08:00', days: [2] } });
  assert.equal(row().enabled, false);
  const resumed = await schedules.setScheduledTaskPaused(mine, id, false);
  assert.ok(Date.parse(resumed.nextRunAt!) > Date.now());
  assert.equal(new Date(resumed.nextRunAt!).getUTCDay(), 2);
  assert.equal((row().repeat as Row).paused, undefined);

  // Run now records a run, tells the person and leaves the next time alone.
  const due = row().next_run_at;
  assert.deepEqual(await schedules.runScheduledTaskNow(mine, id), { outcome: 'told', answer: 'The report.' });
  assert.equal(row().next_run_at, due);
  assert.deepEqual(told, ['The report.']);
  const board = (await schedules.scheduleBoard(mine))[0]!;
  assert.equal(board.status, 'active');
  assert.equal(board.runs[0]!.answer, 'The report.');
  assert.ok(board.upcoming.length > 5);

  // A change said in chat replaces the task and keeps its history; "pause" in chat pauses it.
  decision = { action: 'change', ids: [id], task: 'Write the weekly report', repeat: { kind: 'daily', time: '10:00', days: [3] } };
  await schedules.handleScheduleMessage(mine, { message: 'move it to Wednesday', timeZone: 'Europe/London' });
  assert.equal(db.business_automation_rules!.length, 1);
  const now = row().id as string;
  assert.equal(db.business_automation_events![0]!.rule_id, now);
  decision = { action: 'pause', ids: [now] };
  const paused = await schedules.handleScheduleMessage(mine, { message: 'pause it' });
  assert.equal(paused.changed, 'updated');
  assert.equal(row().enabled, false);
  decision = { action: 'resume', ids: [now] };
  await schedules.handleScheduleMessage(mine, { message: 'resume it' });
  assert.equal(row().enabled, true);
});

test('a one-time task whose time has passed cannot be resumed, only given a new time', async () => {
  const schedules = await import('./scheduledPrompts.js');
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const mine = createTenantContext({ userId: user, via: 'persisted_owner' });
  const made = await schedules.createScheduledTask(mine, { task: 'Remind me once', repeat: { kind: 'once', at: new Date(Date.now() + 60_000).toISOString() } });
  await schedules.setScheduledTaskPaused(mine, made.id, true);
  db.business_automation_rules!.find((one) => one.id === made.id)!.repeat = { kind: 'once', paused: true, at: new Date(Date.now() - 1_000).toISOString() };
  await assert.rejects(() => schedules.setScheduledTaskPaused(mine, made.id, false), /has passed/);
  const renewed = await schedules.editScheduledTask(mine, made.id, { repeat: { kind: 'once', local: '2099-01-01T10:00' }, timezone: 'UTC' });
  assert.equal(renewed.paused, true);
  assert.equal((await schedules.setScheduledTaskPaused(mine, made.id, false)).nextRunAt, '2099-01-01T10:00:00.000Z');
});

test('coming runs of a task that runs many times a day appear once for each day', async () => {
  const { upcomingRuns } = await import('./scheduledPrompts.js');
  const now = Date.parse('2027-01-02T00:00:00.000Z');
  assert.equal(upcomingRuns({ kind: 'every', minutes: 5 }, 'UTC', '2027-01-02T00:05:00.000Z', now).length, 62);
  assert.equal(upcomingRuns({ kind: 'daily', time: '09:00', days: [1] }, 'UTC', '2027-01-04T09:00:00.000Z', now).length, 9);
  assert.deepEqual(upcomingRuns({ kind: 'once', at: '2027-01-03T09:00:00.000Z' }, 'UTC', null, now), []);
});

test('a chat can set up monthly rules, skip one run, and a counted task stops after its runs', async () => {
  const schedules = await import('./scheduledPrompts.js');
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const mine = createTenantContext({ userId: user, via: 'persisted_owner' });
  db.business_automation_rules = []; db.business_automation_events = []; told = [];
  const row = () => db.business_automation_rules![0]!;

  decision = { action: 'create', task: 'Research my competitors', repeat: { kind: 'monthly', time: '16:00', weekday: 5, nth: -1, times: 2 }, reply: 'Done.' };
  const said = await schedules.handleScheduleMessage(mine, { message: 'last Friday of the month, twice', timeZone: 'UTC' });
  assert.match(said.reply, /every month on the last Friday at 16:00, 2 more times/);

  // Skipping moves to the run after, and does not use one of the counted runs.
  const first = String(row().next_run_at);
  decision = { action: 'skip', ids: [row().id] };
  assert.equal((await schedules.handleScheduleMessage(mine, { message: 'skip the next one', timeZone: 'UTC' })).changed, 'updated');
  assert.ok(String(row().next_run_at) > first);
  assert.equal((row().repeat as Row).left, 2);

  // Each due run counts one down; after the last one the task is finished.
  for (const left of [1, 0]) {
    row().next_run_at = new Date(Date.now() - 60_000).toISOString();
    await schedules.processDueScheduledTasks();
    assert.equal((row().repeat as Row).left, left);
    assert.equal(row().enabled, left > 0);
  }
  assert.equal(told.length, 2);
  assert.equal((await schedules.scheduleBoard(mine))[0]!.status, 'finished');
  await assert.rejects(() => schedules.skipNextRun(mine, String(row().id)), /already finished/);
});
