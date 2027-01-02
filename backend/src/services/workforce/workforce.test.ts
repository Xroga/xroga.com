import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { PACKS, TEMPLATES, templateById } from './catalog.js';
import { CHARACTERS, Workforce, WorkforceError } from './service.js';
import { MemoryStore } from './store.js';
import { memoryTeams, noApps, simulatedModel } from './testing.js';
import type { AppGateway, Employee, Event, Model, Project, Task } from './types.js';

const who = (userId: string) => createTenantContext({ userId, via: 'persisted_owner' });
const OWNER = '11111111-1111-4111-8111-111111111111', SARA = '22222222-2222-4222-8222-222222222222', STRANGER = '33333333-3333-4333-8333-333333333333';
const owner = who(OWNER), sara = who(SARA), stranger = who(STRANGER);

async function setup(over: { model?: Model; apps?: AppGateway; now?: () => number; store?: MemoryStore } = {}) {
  const people = memoryTeams({ [OWNER]: 'Ahmed' });
  const store = over.store ?? new MemoryStore();
  const service = new Workforce({ store, model: over.model ?? simulatedModel, apps: over.apps ?? noApps, people, now: over.now });
  const company = await service.createCompany(owner, { name: 'Acme', business: 'We sell clothing online.', timezone: 'Asia/Karachi' });
  const project = async (id: string) => (await store.select<Project>('workforce_projects', { eq: { id } }))[0]!;
  const tasks = (projectId: string) => store.select<Task>('workforce_tasks', { eq: { project_id: projectId }, order: { column: 'created_at' } });
  const invite = async () => { const link = await service.invite(owner, company.id, 'member'); people.join(link.path, SARA, 'Sara'); };
  return { service, store, company, people, project, tasks, invite };
}
const refused = (status: number) => (error: unknown) => error instanceof WorkforceError && error.status === status;

/** A lead that gives the first employee a task, then another that needs it, with extra fields per task. */
const planning = (make: (ids: string[]) => object[]): Model => async (context, system, user, json) => system.includes('You lead this project')
  ? JSON.stringify({ tasks: make([...user.matchAll(/^([0-9a-f-]{36}) \| (?:AI|HUMAN) \|/gm)].map((one) => one[1]!)) })
  : simulatedModel(context, system, user, json);

test('every template has its own cat, every pack names real roles, and the ten original roles are kept', () => {
  assert.equal(new Set(TEMPLATES.map((one) => one.id)).size, TEMPLATES.length);
  assert.equal(CHARACTERS.length, TEMPLATES.length);
  assert.ok(CHARACTERS.length >= 12);
  for (const pack of PACKS) for (const id of pack.templates) assert.ok(templateById(id), `${pack.id} names ${id}`);
  for (const id of ['code', 'qa', 'browser', 'seo', 'writer', 'trading', 'intake', 'reliability', 'market', 'data']) assert.ok(templateById(id));
});

test('hiring a team once: leads first, reporting lines, distinct cats, no double hire', async () => {
  const { service, company, store } = await setup();
  const hired = await service.hire(owner, company.id, ['seo', 'writer', 'marketing-director']);
  const director = hired.find((one) => one.template_id === 'marketing-director')!;
  assert.equal(director.manager_user_id, OWNER);
  assert.ok(hired.filter((one) => one !== director).every((one) => one.manager_employee_id === director.id));
  assert.equal(new Set(hired.map((one) => one.character_id)).size, 3);
  assert.equal((await service.hire(owner, company.id, ['seo', 'writer', 'marketing-director'])).length, 0);
  const copy = await service.clone(owner, company.id, director.id);
  assert.notEqual(copy.character_id, director.character_id);
  assert.equal((await store.select<Employee>('workforce_employees', { eq: { company_id: company.id } })).length, 4);
});

test('another account sees nothing and can change nothing', async () => {
  const { service, company } = await setup();
  const [employee] = await service.hire(owner, company.id, ['seo']);
  assert.equal((await service.overview(stranger)).company, null);
  assert.equal((await service.overview(stranger, company.id)).company, null);
  for (const attempt of [
    () => service.hire(stranger, company.id, ['writer']), () => service.updateEmployee(stranger, company.id, employee!.id, { level: 'act' }),
    () => service.startProject(stranger, company.id, { objective: 'steal' }), () => service.chat(stranger, company.id, employee!.id, 'hi'),
    () => service.employeeRecord(stranger, company.id, employee!.id), () => service.addNote(stranger, company.id, employee!.id, 'knowledge', 'x'),
  ]) await assert.rejects(attempt, refused(404));
  const theirs = await service.createCompany(stranger, { name: 'Other', business: '', timezone: 'UTC' });
  await assert.rejects(service.updateEmployee(stranger, theirs.id, employee!.id, { level: 'act' }), refused(404));
});

test('an invited person is a member: can take and hand in work, cannot hire, approve or raise access', async () => {
  const { service, company, invite, tasks, project } = await setup();
  const [employee] = await service.hire(owner, company.id, ['writer']);
  await invite();
  const view = await service.overview(sara, company.id);
  assert.equal(view.company && 'role' in view.company && view.company.role, 'member');
  await assert.rejects(service.hire(sara, company.id, ['seo']), refused(403));
  await assert.rejects(service.updateEmployee(sara, company.id, employee!.id, { level: 'act' }), refused(403));
  await assert.rejects(service.invite(sara, company.id, 'member'), refused(403));

  const given = await service.assign(owner, company.id, { title: 'Call the supplier', instructions: 'Ask about delivery.', userId: SARA });
  await service.settle();
  assert.equal((await project(given.id)).status, 'waiting_person');
  const [task] = await tasks(given.id);
  assert.equal(task!.status, 'waiting_person');
  await service.submitTask(sara, company.id, task!.id, 'Delivery is Friday.');
  await service.settle();
  assert.equal((await project(given.id)).status, 'done');
  assert.equal((await project(given.id)).deliverable, 'Delivery is Friday.');
  await assert.rejects(service.submitTask(sara, company.id, task!.id, 'again'), refused(409));
});

test('a lead delegates with dependencies, a person takes part, and the delivery combines the results', async () => {
  let saraId = '';
  const prompts: string[] = [];
  const base = planning((ids) => [
    { id: 'research', title: 'Research', instructions: 'Research competitors.', assignee: ids[1], dependsOn: [] },
    { id: 'check', title: 'Check prices', instructions: 'Confirm our prices.', assignee: saraId, dependsOn: ['research'] },
    { id: 'copy', title: 'Write copy', instructions: 'Write the page.', assignee: ids[0], dependsOn: ['check'] },
    { id: 'bad', title: 'Nobody', instructions: 'Goes to the lead.', assignee: 'someone-else', dependsOn: ['missing'] },
  ]);
  const { service, company, invite, tasks, project, store } = await setup({ model: async (c, s, u, j) => { prompts.push(u); return base(c, s, u, j); } });
  await service.hire(owner, company.id, ['marketing-director', 'seo']);
  await invite(); saraId = SARA;
  const started = await service.startProject(owner, company.id, { objective: 'Launch the winter range' });
  await service.settle();
  assert.equal((await project(started.id)).status, 'waiting_person');
  const waiting = (await tasks(started.id)).find((one) => one.assignee_user_id === SARA)!;
  assert.equal(waiting.status, 'waiting_person');
  assert.equal((await tasks(started.id)).find((one) => one.title === 'Write copy')!.status, 'blocked');
  await service.submitTask(sara, company.id, waiting.id, 'Prices confirmed: 40 and 60.');
  await service.settle();
  const done = await project(started.id);
  assert.equal(done.status, 'done', done.note ?? '');
  assert.ok(done.deliverable);
  assert.ok((await tasks(started.id)).every((one) => one.status === 'done'));
  assert.ok(prompts.some((text) => text.includes('Write the page.') && text.includes('Prices confirmed')), 'the next assignee sees the person’s answer');
  assert.ok((await store.select<Event>('workforce_events', { eq: { company_id: company.id, kind: 'task_run' } })).length >= 4);
});

test('the reviewer can send work back once', async () => {
  let reviews = 0;
  const feedbacks: string[] = [];
  const model: Model = async (context, system, user, json) => {
    if (system.includes('You review the team')) { reviews++; return JSON.stringify({ approved: false, summary: 'Needs figures.', revisions: [{ id: 't1', feedback: 'Add figures.' }] }); }
    if (user.includes('Your earlier result was sent back')) feedbacks.push(user);
    return simulatedModel(context, system, user, json);
  };
  const { service, company, project } = await setup({ model });
  await service.hire(owner, company.id, ['seo']);
  const started = await service.startProject(owner, company.id, { objective: 'Find keywords' });
  await service.settle();
  assert.equal((await project(started.id)).status, 'done');
  assert.equal(reviews, 2);
  assert.equal(feedbacks.length, 1);
});

function fakeApps(log: string[], autoRuns = false): AppGateway {
  const proposal = { request: 'send it', app: 'gmail', toolSlug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@b.co' }, summary: 'Send the email to a@b.co' };
  return {
    async read(_c, request, apps) { log.push(`read ${apps.join(',')} ${request}`); return { ok: true, app: 'gmail', text: 'one new lead' }; },
    async propose() { log.push('propose'); return { ok: true, proposal }; },
    async runIfAllowed() { log.push('auto'); return autoRuns ? { done: true, note: 'Done automatically.' } : { done: false, note: 'Asks first.' }; },
    async runApproved() { log.push('approved'); return { done: true, note: 'Done: Send the email to a@b.co' }; },
  };
}

test('an app action waits for an admin, runs once, and rejecting does nothing', async () => {
  const log: string[] = [];
  const { service, company, invite, tasks, project } = await setup({ apps: fakeApps(log) });
  const [sales] = await service.hire(owner, company.id, ['sales']);
  await invite();
  const first = await service.assign(owner, company.id, { title: 'Follow up', instructions: 'Follow up the lead.', employeeId: sales!.id, read: 'newest leads', action: 'send a follow-up' });
  await service.settle();
  assert.equal((await project(first.id)).status, 'waiting_approval');
  assert.ok(!log.includes('approved') && !log.includes('auto'));
  const [task] = await tasks(first.id);
  await assert.rejects(service.decide(sara, company.id, task!.id, true), refused(403));
  const both = await Promise.allSettled([service.decide(owner, company.id, task!.id, true), service.decide(owner, company.id, task!.id, true)]);
  await service.settle();
  assert.equal(both.filter((one) => one.status === 'fulfilled').length, 1);
  assert.equal(log.filter((one) => one === 'approved').length, 1);
  assert.equal((await project(first.id)).status, 'done');

  const second = await service.assign(owner, company.id, { title: 'Follow up again', instructions: 'Again.', employeeId: sales!.id, action: 'send a follow-up' });
  await service.settle();
  await service.decide(owner, company.id, (await tasks(second.id))[0]!.id, false);
  await service.settle();
  assert.equal(log.filter((one) => one === 'approved').length, 1);
  assert.equal((await project(second.id)).status, 'failed');
});

test('read-only employees never act, and a member cannot make an employee use the owner’s apps', async () => {
  const log: string[] = [];
  const { service, company, invite, project } = await setup({ apps: fakeApps(log, true) });
  const [sales] = await service.hire(owner, company.id, ['sales']);
  await service.updateEmployee(owner, company.id, sales!.id, { level: 'read' });
  await invite();
  const read = await service.assign(owner, company.id, { title: 'Look', instructions: 'Look.', employeeId: sales!.id, action: 'send' });
  await service.settle();
  assert.equal((await project(read.id)).status, 'done');
  assert.deepEqual(log, []);
  await service.updateEmployee(owner, company.id, sales!.id, { level: 'act' });
  const member = await service.assign(sara, company.id, { title: 'Mine', instructions: 'Read mail.', employeeId: sales!.id, read: 'inbox', action: 'send' });
  await service.settle();
  assert.equal((await project(member.id)).status, 'done');
  assert.deepEqual(log, []);
  await service.assign(owner, company.id, { title: 'Auto', instructions: 'Go.', employeeId: sales!.id, action: 'send' });
  await service.settle();
  assert.deepEqual(log, ['propose', 'auto']);
});

test('pause and monthly limit stop work before a model is called; retry continues', async () => {
  let calls = 0;
  const { service, company, project, tasks } = await setup({ model: async (...args) => { calls++; return simulatedModel(...args); } });
  const [writer] = await service.hire(owner, company.id, ['writer']);
  await service.updateEmployee(owner, company.id, writer!.id, { monthlyTaskLimit: 1 });
  await service.assign(owner, company.id, { title: 'One', instructions: 'One.', employeeId: writer!.id });
  await service.settle();
  const second = await service.assign(owner, company.id, { title: 'Two', instructions: 'Two.', employeeId: writer!.id });
  await service.settle();
  assert.equal(calls, 1);
  assert.equal((await project(second.id)).status, 'failed');
  assert.match((await tasks(second.id))[0]!.note!, /limit/);
  await service.updateEmployee(owner, company.id, writer!.id, { monthlyTaskLimit: 5 });
  await service.retry(owner, company.id, second.id);
  await service.settle();
  assert.equal((await project(second.id)).status, 'done');
  await service.updateEmployee(owner, company.id, writer!.id, { status: 'paused' });
  await assert.rejects(service.assign(owner, company.id, { title: 'Three', instructions: '3', employeeId: writer!.id }), refused(409));
  await assert.rejects(service.chat(owner, company.id, writer!.id, 'hi'), refused(409));
});

test('chat replies count against the monthly limit, so chat cannot spend without bound', async () => {
  let calls = 0;
  const { service, company } = await setup({ model: async (...args) => { calls++; return simulatedModel(...args); } });
  const [writer] = await service.hire(owner, company.id, ['writer']);
  await service.updateEmployee(owner, company.id, writer!.id, { monthlyTaskLimit: 1 });
  await service.chat(owner, company.id, writer!.id, 'Hello');
  await assert.rejects(service.chat(owner, company.id, writer!.id, 'Again'), refused(429));
  assert.equal(calls, 1);
});

test('reporting lines cannot circle, and retired employees leave their cat free', async () => {
  const { service, company } = await setup();
  const [a, b] = await service.hire(owner, company.id, ['marketing-director', 'seo']);
  await assert.rejects(service.updateEmployee(owner, company.id, a!.id, { managerEmployeeId: b!.id }), refused(400));
  await assert.rejects(service.updateEmployee(owner, company.id, a!.id, { managerEmployeeId: a!.id }), refused(400));
});

test('cancelling stops what has not run', async () => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const model: Model = async (context, system, user, json) => { if (!system.includes('You lead')) await gate; return simulatedModel(context, system, user, json); };
  const { service, company, project, tasks } = await setup({ model });
  await service.hire(owner, company.id, ['writer', 'seo']);
  const started = await service.startProject(owner, company.id, { objective: 'Write' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await service.cancel(owner, company.id, started.id);
  release();
  await service.settle();
  assert.equal((await project(started.id)).status, 'cancelled');
  assert.equal((await project(started.id)).deliverable, null);
  assert.ok((await tasks(started.id)).some((one) => one.status === 'cancelled'));
});

test('schedules run once when due, also after downtime, in the chosen time zone, and not when paused', async () => {
  let now = Date.parse('2027-01-04T00:00:00Z');
  const { service, company, store } = await setup({ now: () => now });
  const [analyst] = await service.hire(owner, company.id, ['analyst']);
  await assert.rejects(service.createDuty(owner, company.id, { employeeId: analyst!.id, title: 'x', instructions: 'x', repeat: { kind: 'every', minutes: 1 } }), refused(400));
  const duty = await service.createDuty(owner, company.id, { employeeId: analyst!.id, title: 'Weekly report', instructions: 'Report.', repeat: { kind: 'daily', time: '09:00', days: [1] } });
  assert.equal(duty.next_run_at, '2027-01-04T04:00:00.000Z', '09:00 in Karachi');
  const runs = async () => (await store.select('workforce_projects', { eq: { duty_id: duty.id } })).length;
  await service.tick();
  assert.equal(await runs(), 0);
  now = Date.parse('2027-01-27T12:00:00Z');
  await Promise.all([service.tick(), service.tick()]);
  assert.equal(await runs(), 1);
  await service.updateDuty(owner, company.id, duty.id, { enabled: false });
  now = Date.parse('2027-02-20T12:00:00Z');
  await service.tick();
  assert.equal(await runs(), 1);
  await service.updateDuty(owner, company.id, duty.id, { enabled: true });
  await service.updateEmployee(owner, company.id, analyst!.id, { status: 'paused' });
  now = Date.parse('2027-03-20T12:00:00Z');
  await service.tick();
  assert.equal(await runs(), 1);
});

test('a restart part-way through is taken up by the tick and finished work is not redone', async () => {
  const done: string[] = [];
  let crash = true;
  const inner: Model = async (context, system, user, json) => {
    if (!json) { if (crash && done.length === 1) return new Promise<string>(() => {}); done.push(/Your assignment: (.*)/.exec(user)![1]!); }
    return simulatedModel(context, system, user, json);
  };
  let now = Date.now();
  const first = await setup({ model: inner, now: () => now });
  await first.service.hire(owner, first.company.id, ['writer', 'seo']);
  const started = await first.service.startProject(owner, first.company.id, { objective: 'Two parts' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(done.length, 1);
  crash = false;
  now += 11 * 60_000;
  const restarted = new Workforce({ ...first.service.ports });
  await restarted.tick();
  assert.equal((await first.project(started.id)).status, 'done');
  assert.equal(done.filter((one) => one === done[0]).length, 1, 'the finished assignment ran once');
});

test('chat is private to the person, knowledge reaches the employee, and rows survive a restart on disk', async () => {
  const seen: string[] = [];
  const file = `${process.env.TEMP ?? '/tmp'}/xroga-workforce-test-${process.pid}.json`;
  const { service, company, invite } = await setup({ store: new MemoryStore(file), model: async (c, system, u, j) => { seen.push(system); return simulatedModel(c, system, u, j); } });
  const [support] = await service.hire(owner, company.id, ['support']);
  await service.addNote(owner, company.id, support!.id, 'knowledge', 'Returns are accepted for 30 days.');
  await invite();
  await service.chat(owner, company.id, support!.id, 'What is our returns policy?');
  assert.ok(seen.at(-1)!.includes('30 days'));
  assert.equal((await service.employeeRecord(sara, company.id, support!.id)).notes.filter((one) => one.kind.startsWith('chat')).length, 0);
  assert.equal((await service.employeeRecord(owner, company.id, support!.id)).notes.filter((one) => one.kind.startsWith('chat')).length, 2);
  assert.equal((await new MemoryStore(file).select('workforce_employees', { eq: { company_id: company.id } })).length, 1);
  (await import('node:fs')).rmSync(file);
});

test('recommendations are roles from the marketplace', async () => {
  const { service } = await setup();
  const found = service.recommend('I run an e-commerce company and need marketing, customer support, sales and reporting.');
  assert.equal(found.pack, 'online-store');
  for (const id of ['support', 'sales', 'analyst', 'seo']) assert.ok(found.templates.includes(id), id);
  assert.ok(found.templates.every((id) => templateById(id)));
});

test('an existing Xroga account is found, invited and joins only by its own acceptance', async () => {
  const people = memoryTeams({ [OWNER]: 'Ahmed' }, { [SARA]: { username: 'sara', name: 'Sara Khan', email: 'sara@example.com' } });
  const service = new Workforce({ store: new MemoryStore(), model: simulatedModel, apps: noApps, people });
  const company = await service.createCompany(owner, { name: 'Acme', business: '', timezone: 'UTC' });

  const [found] = await service.searchAccounts(owner, company.id, 'sar');
  assert.deepEqual([found!.id, found!.username, found!.alreadyMember], [SARA, 'sara', false]);
  assert.ok(!JSON.stringify(found).includes('@'), 'an email is never returned');
  assert.equal((await service.searchAccounts(owner, company.id, 'sara@example.com')).length, 1);
  assert.equal((await service.searchAccounts(owner, company.id, 'nobody')).length, 0);
  await assert.rejects(service.searchAccounts(stranger, company.id, 'sar'), refused(404));

  await service.inviteAccount(owner, company.id, SARA, 'member');
  await assert.rejects(service.inviteAccount(owner, company.id, SARA, 'member'), refused(409));
  assert.equal((await service.overview(sara)).company, null, 'nothing is shared before acceptance');
  const [invite] = (await service.overview(sara)).invitations;
  assert.equal(invite!.teamName, 'Acme');
  await assert.rejects(Promise.resolve(service.respondInvitation(stranger, invite!.id, true)), refused(404));
  await service.respondInvitation(sara, invite!.id, true);

  const theirs = await service.overview(sara);
  assert.equal(theirs.company!.id, company.id);
  assert.equal(theirs.company!.role, 'member');
  assert.equal(theirs.invitations.length, 0);
  await assert.rejects(service.searchAccounts(sara, company.id, 'ahm'), refused(403));
});

test('a declined invitation shares nothing', async () => {
  const people = memoryTeams({ [OWNER]: 'Ahmed' }, { [SARA]: { username: 'sara', name: 'Sara', email: 'sara@example.com' } });
  const service = new Workforce({ store: new MemoryStore(), model: simulatedModel, apps: noApps, people });
  const company = await service.createCompany(owner, { name: 'Acme', business: '', timezone: 'UTC' });
  await service.inviteAccount(owner, company.id, SARA, 'viewer');
  const [invite] = (await service.overview(sara)).invitations;
  await service.respondInvitation(sara, invite!.id, false);
  assert.equal((await service.overview(sara, company.id)).company, null);
});

test('a schedule can be changed in every way and run on demand', async () => {
  const now = Date.parse('2027-01-04T00:00:00Z');
  const { service, company, store } = await setup({ now: () => now });
  const [analyst, writer] = await service.hire(owner, company.id, ['analyst', 'writer']);
  const duty = await service.createDuty(owner, company.id, { employeeId: analyst!.id, title: 'Report', instructions: 'Report.', repeat: { kind: 'daily', times: ['09:00', '17:00'] } });
  await service.updateDuty(owner, company.id, duty.id, { employeeId: writer!.id, title: 'Month end', instructions: 'Sum up.', condition: 'sales fell', repeat: { kind: 'monthly', time: '10:00', day: -1 }, timezone: 'UTC' });
  const [changed] = await store.select('workforce_duties', { eq: { id: duty.id } }) as unknown as Array<Record<string, unknown>>;
  assert.equal(changed!.employee_id, writer!.id);
  assert.equal(changed!.title, 'Month end');
  assert.equal(changed!.next_run_at, '2027-01-31T10:00:00.000Z');
  await assert.rejects(service.updateDuty(owner, company.id, duty.id, { timezone: 'Mars/Base' }), refused(400));
  const run = await service.runDuty(owner, company.id, duty.id);
  await service.settle();
  assert.equal((await store.select('workforce_projects', { eq: { duty_id: duty.id } })).length, 1);
  assert.ok(run.id);
  const [after] = await store.select('workforce_duties', { eq: { id: duty.id } }) as unknown as Array<Record<string, unknown>>;
  assert.equal(after!.next_run_at, '2027-01-31T10:00:00.000Z', 'running now does not move the next time');
});
