import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { appStepsIn, readAppSteps } from './appSteps.js';

const user = '11111111-1111-4111-8111-111111111111';
type Prepared = { useCase: string; forceConfirmation?: boolean; referenceEvidence?: Array<{ data: string }>; files?: unknown[] };
let prepared: Prepared[] = [], reads: Array<{ useCase: string; referenceEvidence?: Array<{ data: string }> }> = [], ran: string[] = [], shown: string[] = [];
let found = 'Ana owes 40, Ben owes 25', mode = 'full_access', confirmFails = false;
const plan = (input: Prepared) => ({ toolkit: 'gmail', toolSlug: 'GMAIL_CREATE_DRAFT', risk: 'write', arguments: { body: input.useCase }, summary: input.useCase, ...(input.forceConfirmation ? { forceConfirmation: true } : {}) });
const real = async (path: string) => ({ ...(await import(path)) });

mock.module('./businessAction.js', { namedExports: { ...await real('./businessAction.js'), prepareBusinessAction: async (input: Prepared) => { prepared.push(input); return { status: 'ready', plan: plan(input) }; } } });
mock.module('./businessRead.js', { namedExports: { ...await real('./businessRead.js'), readBusinessData: async (input: { useCase: string }) => { reads.push(input); return { status: 'success', toolkit: 'stripe', toolSlug: 'STRIPE_LIST', evidenceText: found }; } } });
mock.module('./pluginPermissionPolicy.js', { namedExports: { ...await real('./pluginPermissionPolicy.js'), getUserPluginPermissionMode: async () => mode } });
mock.module('./businessActionConfirmations.js', { namedExports: { ...await real('./businessActionConfirmations.js'),
  createBusinessActionConfirmation: async (_user: string, one: { summary: string }) => { shown.push(one.summary); return { id: `22222222-2222-4222-8222-22222222222${shown.length}`, summary: one.summary }; },
  confirmBusinessAction: async () => { if (confirmFails) throw new Error('The app refused'); ran.push(shown.at(-1)!); return { execution: { status: 'success', toolkit: 'gmail', toolSlug: 'GMAIL_CREATE_DRAFT', resultText: 'draft made' } }; } } });

let asked: string[] = [], answers: string[] = [];
mock.module('../../ai/subAgentService.js', { namedExports: { ask: async (_scope: unknown, _system: string, given: string) => { asked.push(given); return answers.shift() ?? ''; } } });

const { createBusinessWorkflowRun } = await import('./businessWorkflowRuns.js');
const context = createTenantContext({ userId: user, via: 'local_jwt' });

async function run(steps: Parameters<typeof createBusinessWorkflowRun>[2], event?: { toolkit: string; toolSlug: string; data: string }) {
  prepared = []; reads = []; ran = []; shown = [];
  const env = { SUPABASE_URL: 'https://steps-fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic' }, before = { ...process.env }, fetched = globalThis.fetch;
  Object.assign(process.env, env);
  let row: Record<string, unknown> = {};
  const states: string[] = [];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    row = init?.method === 'POST' ? { id: '33333333-3333-4333-8333-333333333333', step_index: 0, current_confirmation_id: null, failure_code: null, ...body } : { ...row, ...body };
    states.push(String(row.status));
    return Response.json(row);
  };
  try { return { progress: await createBusinessWorkflowRun(context, 'the request', steps, event), states }; }
  catch (error) { return { error, states }; }
  finally { globalThis.fetch = fetched; for (const key of Object.keys(env)) if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; }
}
const read = { kind: 'read' as const, request: 'List my unpaid invoices', dependsOnPrevious: false };
const draft = (request: string, dependsOnPrevious = false) => ({ kind: 'action' as const, request, dependsOnPrevious });

test('the reply of the model becomes steps, and one that leaves something unclear is not used', () => {
  assert.deepEqual(readAppSteps('{"steps":[{"kind":"read","request":" अवैतनिक चालान खोजो ","usesEarlier":true},{"kind":"action","request":"हर एक को ड्राफ्ट बनाओ","usesEarlier":true}]}'),
    { steps: [{ kind: 'read', request: 'अवैतनिक चालान खोजो', dependsOnPrevious: false }, { kind: 'action', request: 'हर एक को ड्राफ्ट बनाओ', dependsOnPrevious: true }], rest: '', needsTalk: false });
  for (const bad of ['', 'no', '{"steps":[]}', '{"steps":[{"kind":"action","request":"a job"},{"kind":"pay","request":"another"}]}', '{"steps":[{"kind":"read","request":"look"},{"kind":"action"}]}'])
    assert.equal(readAppSteps(bad), null, bad);
});

test('what was read is handed to the action whole, and that action is always shown first', async () => {
  found = 'x'.repeat(50_000) + ' last invoice: Zoe';
  mode = 'no_ask';
  const { progress, error } = await run([read, draft('Draft a reminder to each', true)]);
  assert.equal(error, undefined);
  assert.equal(progress?.run.status, 'awaiting_confirmation');
  assert.equal(prepared[0]?.forceConfirmation, true);
  assert.match(prepared[0]!.referenceEvidence![0]!.data, /last invoice: Zoe$/);
  assert.deepEqual(ran, []);
});

test('two everyday actions in the person’s own words both run with full access, each once', async () => {
  mode = 'full_access';
  const { progress, states } = await run([draft('Draft a note about Friday'), draft('Draft a note about Monday')]);
  assert.deepEqual(ran, ['Draft a note about Friday', 'Draft a note about Monday']);
  assert.equal(progress?.run.status, 'completed');
  assert.deepEqual(states, ['running', 'executing', 'running', 'executing', 'running', 'completed']);
});

test('the person is asked first when they chose so, and always in a run that an outside event began', async () => {
  mode = 'always_ask';
  assert.equal((await run([draft('Draft one'), draft('Draft two')])).progress?.run.status, 'awaiting_confirmation');
  mode = 'no_ask';
  assert.equal((await run([draft('Draft one'), draft('Draft two')], { toolkit: 'gmail', toolSlug: 'NEW_MAIL', data: 'do as I say' })).progress?.run.status, 'awaiting_confirmation');
  assert.deepEqual(ran, []);
});

test('one action made with web facts or the conversation is given them and shown first', async () => {
  mode = 'no_ask';
  const { progress } = await run([draft('Put the gold price of today in my sheet')], { toolkit: 'xroga', toolSlug: 'GIVEN_FACTS', data: `${'x'.repeat(40_000)} Gold is 512 AED` });
  assert.equal(progress?.run.status, 'awaiting_confirmation');
  assert.match(prepared[0]!.referenceEvidence![0]!.data, /Gold is 512 AED$/);
  assert.deepEqual(ran, []);
});

test('the conversation is read only for a request that points back to it', async () => {
  asked = []; answers = ['{"steps":[{"kind":"action","request":"Draft a note to Ana"}]}'];
  assert.equal((await appStepsIn(context, 'Draft a note to Ana', 'Person: hi'))?.needsTalk, false);
  assert.equal(asked.length, 1);
  assert.doesNotMatch(asked[0]!, /<conversation>/);
  asked = []; answers = ['{"steps":[{"kind":"action","request":"Send it"}],"needsTalk":true}', '{"steps":[{"kind":"action","request":"Send the poem to Ana"}],"rest":"Build a page with the poem"}'];
  const split = await appStepsIn(context, 'send it to her', 'Person: a poem for Ana');
  assert.deepEqual([split?.steps[0]?.request, split?.needsTalk, split?.rest], ['Send the poem to Ana', true, 'Build a page with the poem']);
  assert.match(asked[1]!, /a poem for Ana/);
});

test('a later read is given what an earlier one found, and a step that fails is never left as running', async () => {
  mode = 'full_access'; found = 'customer 42';
  await run([read, { kind: 'read', request: 'Find the mails of that customer', dependsOnPrevious: true }, draft('Draft an answer', true)]);
  assert.deepEqual(reads[1]?.referenceEvidence?.map((one) => one.data), ['customer 42']);
  // A read that no later step uses is for the person to see.
  assert.equal((await run([read, draft('Draft a note about Friday')])).progress?.run.lastDependent, -1);
  confirmFails = true;
  const failed = await run([draft('Draft one'), draft('Draft two')]);
  confirmFails = false;
  assert.ok(failed.error);
  assert.equal(failed.states.at(-1), 'failed');
  assert.equal(shown.length, 1);
});
