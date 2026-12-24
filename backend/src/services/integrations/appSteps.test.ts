import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { appStepsIn, readAppSteps } from './appSteps.js';

const user = '11111111-1111-4111-8111-111111111111';
type Prepared = { useCase: string; app?: string; forceConfirmation?: boolean; referenceEvidence?: Array<{ data: string }>; files?: unknown[] };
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

const { createBusinessWorkflowRun, resumeBusinessWorkflowAfterConfirmation } = await import('./businessWorkflowRuns.js');
const context = createTenantContext({ userId: user, via: 'local_jwt' });

async function run(steps: Parameters<typeof createBusinessWorkflowRun>[2], event?: { toolkit: string; toolSlug: string; data: string }, files?: Array<{ name: string; mimeType: string; bytes: Buffer }>, approve?: (row: Record<string, unknown>) => void) {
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
  try {
    let progress = await createBusinessWorkflowRun(context, 'the request', steps, event, files);
    if (approve) {
      approve(row);
      progress = (await resumeBusinessWorkflowAfterConfirmation(context, String(row.current_confirmation_id), { status: 'success', toolkit: 'gmail', toolSlug: 'GMAIL_CREATE_DRAFT', resultText: 'done', resultDigest: 'a'.repeat(64) }))!;
    }
    return { progress, states };
  }
  catch (error) { return { error, states }; }
  finally { globalThis.fetch = fetched; for (const key of Object.keys(env)) if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; }
}
const read = { kind: 'read' as const, request: 'List my unpaid invoices', dependsOnPrevious: false };
const draft = (request: string, dependsOnPrevious = false) => ({ kind: 'action' as const, request, dependsOnPrevious });

test('the reply of the model becomes steps, and one that leaves something unclear is not used', () => {
  assert.deepEqual(readAppSteps('{"steps":[{"kind":"read","request":" अवैतनिक चालान खोजो ","usesEarlier":true},{"kind":"action","request":"हर एक को ड्राफ्ट बनाओ","usesEarlier":true}]}'),
    { steps: [{ kind: 'read', request: 'अवैतनिक चालान खोजो', dependsOnPrevious: false }, { kind: 'action', request: 'हर एक को ड्राफ्ट बनाओ', dependsOnPrevious: true }], rest: '', needsTalk: false, readsFiles: false, publicFacts: [] });
  assert.deepEqual(readAppSteps('{"steps":[{"kind":"action","request":"Put it in my sheet"}],"publicFacts":[" gold price today ","",3]}')?.publicFacts, ['gold price today']);
  for (const bad of ['', 'no', '{"steps":[]}', '{"steps":[{"kind":"action","request":"a job"},{"kind":"pay","request":"another"}]}', '{"steps":[{"kind":"read","request":"look"},{"kind":"action"}]}'])
    assert.equal(readAppSteps(bad), null, bad);
});

test('what was read is handed to the action whole, and that action is shown first, unless Full access was chosen', async () => {
  found = 'x'.repeat(50_000) + ' last invoice: Zoe';
  mode = 'full_access';
  const { progress, error } = await run([read, draft('Draft a reminder to each', true)]);
  assert.equal(error, undefined);
  assert.equal(progress?.run.status, 'awaiting_confirmation');
  assert.equal(prepared[0]?.forceConfirmation, true);
  assert.match(prepared[0]!.referenceEvidence![0]!.data, /last invoice: Zoe$/);
  assert.deepEqual(ran, []);
  // Chosen in the chat bar (owner decision, 2026-12-24): it runs, and each step is shown while it happens.
  mode = 'no_ask';
  const chosen = await run([read, draft('Draft a reminder to each', true)]);
  assert.equal(chosen.error, undefined);
  assert.equal(chosen.progress?.run.status, 'completed');
  assert.equal(prepared[0]?.forceConfirmation, false);
  assert.match(prepared[0]!.referenceEvidence![0]!.data, /last invoice: Zoe$/);
  assert.deepEqual(ran, ['Draft a reminder to each']);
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

test('one action made with web facts or the conversation is given them and shown first, unless Full access was chosen', async () => {
  mode = 'full_access';
  const facts = { toolkit: 'xroga', toolSlug: 'GIVEN_FACTS', data: `${'x'.repeat(40_000)} Gold is 512 AED` };
  const { progress } = await run([draft('Put the gold price of today in my sheet')], facts);
  assert.equal(progress?.run.status, 'awaiting_confirmation');
  assert.match(prepared[0]!.referenceEvidence![0]!.data, /Gold is 512 AED$/);
  assert.deepEqual(ran, []);
  mode = 'no_ask';
  assert.equal((await run([draft('Put the gold price of today in my sheet')], facts)).progress?.run.status, 'completed');
  assert.deepEqual(ran, ['Put the gold price of today in my sheet']);
});

test('an attached file is still there after an approval, and one that is gone stops the run and says so', async () => {
  mode = 'always_ask';
  const file = { name: 'cv.pdf', mimeType: 'application/pdf', bytes: Buffer.from('the cv') };
  const steps = [draft('Draft a mail with cv.pdf'), draft('Save cv.pdf in my drive')];
  const kept = await run(steps, undefined, [file], (row) => assert.equal(JSON.stringify(row).includes(file.bytes.toString('base64')), false));
  assert.equal(kept.progress?.run.status, 'awaiting_confirmation');
  assert.equal(prepared.length, 2);
  assert.deepEqual(prepared[1]?.files, [file]);
  const gone = await run(steps, undefined, [file], (row) => { (row.steps as Array<{ files: Array<{ sha256: string }> }>)[0]!.files[0]!.sha256 = 'f'.repeat(64); });
  assert.deepEqual([gone.progress?.run.status, gone.progress?.run.failureCode, prepared.length], ['setup_required', 'APP_FILE_GONE', 1]);
});

test('a step keeps the app it is done in and passes it on', async () => {
  mode = 'always_ask';
  const steps = readAppSteps('{"steps":[{"kind":"action","request":"Create a Google Doc of my Gmail subjects","app":" Google Docs "}]}')!.steps;
  assert.equal(steps[0]?.app, 'Google Docs');
  await run(steps);
  assert.equal(prepared[0]?.app, 'Google Docs');
});

test('the names of attached files are given, and what is inside them only when a step needs it', async () => {
  asked = []; answers = ['{"steps":[{"kind":"action","request":"Put the rows of list.csv in my sheet"}],"readsFiles":true}'];
  assert.equal((await appStepsIn(context, 'put these in my sheet', '', ['list.csv']))?.readsFiles, true);
  assert.match(asked[0]!, /<attached-files>\nlist\.csv/);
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
