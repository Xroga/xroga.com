import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const user = '11111111-1111-4111-8111-111111111111';
const tool = (slug: string, field: string) => ({ slug, toolkit: 'github', name: slug, description: slug, readOnly: true,
  inputSchema: { type: 'object', required: [field], properties: { [field]: { type: 'string' } }, additionalProperties: false } });
const tools = [tool('GITHUB_LIST_WORKFLOW_RUNS', 'repo'), tool('GITHUB_LIST_RUN_JOBS', 'run'), tool('GITHUB_GET_JOB_LOGS', 'job')];
const answers: Record<string, unknown> = { GITHUB_LIST_WORKFLOW_RUNS: { runs: [{ id: 'r9', conclusion: 'failure' }] }, GITHUB_LIST_RUN_JOBS: { jobs: [{ id: 'j3', conclusion: 'failure' }] }, GITHUB_GET_JOB_LOGS: 'TypeError: x is undefined' };
let replies: object[] = [], asked: Array<Record<string, unknown>> = [], searched: string[] = [], read: string[] = [], refuse = '';

const actual = () => import('./composioClient.js');
mock.module('../../ai/tenantModelDispatch.js', { namedExports: {
  withTenantModelReservation: async (input: { payload: unknown; execute: (dispatch: unknown) => Promise<unknown> }) => input.execute({ payload: input.payload, beforeDispatch: async () => {} }) } });

async function start() {
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const real = await actual();
  mock.module('./composioClient.js', { namedExports: { ...real,
    searchComposioTools: async (_user: string, input: { query: string }) => { searched.push(input.query); return { sessionId: 'trs_1', tools, guidance: '', skill: null }; },
    listComposioToolkits: async () => [{ toolkit: 'github', connected: true, connectedAccountId: 'c1' }],
    executeComposioReadTool: async (_user: string, input: { toolSlug: string }) => { read.push(input.toolSlug); return input.toolSlug === refuse ? { error: 'refused' } : { data: answers[input.toolSlug] }; } } });
  const openai = await import('../../ai/openaiCompat.js');
  mock.module('../../ai/openaiCompat.js', { namedExports: { ...openai, chatCompletion: async (_model: string, messages: Array<{ content: string }>) => {
    asked.push(JSON.parse(messages.at(-1)!.content) as Record<string, unknown>); return { text: JSON.stringify(replies.shift()), inputTokens: 1, outputTokens: 1 }; } } });
  const { readBusinessData } = await import('./businessRead.js');
  const tenantContext = createTenantContext({ userId: user, via: 'persisted_owner' });
  return async (useCase: string, script: object[], bad = '') => {
    replies = script; asked = []; searched = []; read = []; refuse = bad;
    return readBusinessData({ userId: user, tenantContext, useCase });
  };
}

test('app reads', async (t) => {
  const run = await start();
  await t.test('a job that needs three reads makes three, each with what the last one returned', async () => {
    const got = await run('Why did my build fail?', [
      { toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' }, then: 'the jobs of the failed run on GitHub', playbook: 'failed-check' },
      { toolSlug: tools[1]!.slug, arguments: { run: 'r9' }, then: 'the log of the failed job on GitHub' },
      { toolSlug: tools[2]!.slug, arguments: { job: 'j3' } }]);
    assert.equal(got.status, 'success');
    if (got.status !== 'success') return;
    assert.deepEqual(read, tools.map((one) => one.slug));
    assert.equal(got.reads, 3);
    assert.match(got.evidenceText, /Read 1: GITHUB_LIST_WORKFLOW_RUNS[\s\S]*Read 3: GITHUB_GET_JOB_LOGS[\s\S]*TypeError/);
    assert.match(got.how ?? '', /first error line/);
    assert.deepEqual(searched.slice(1), ['the jobs of the failed run on GitHub', 'the log of the failed job on GitHub']);
    assert.match(JSON.stringify(asked[1]), /r9[\s\S]*first job that failed/);
    assert.ok(asked[0]!.guides && !asked[1]!.guides);
  });
  await t.test('a simple read stays one read and one model call', async () => {
    const got = await run('List my runs', [{ toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' } }]);
    assert.equal(asked.length, 1);
    assert.ok(got.status === 'success' && got.reads === 1 && !got.evidenceText.startsWith('Read 1') && !got.how);
  });
  await t.test('reads that do not need one another are made together, in one model call', async () => {
    const got = await run('Compare my two repositories and open job j3', [{ toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' },
      each: { argument: 'repo', values: ['me/app', 'me/site', 'me/shop'] }, also: [{ toolSlug: tools[2]!.slug, arguments: { job: 'j3' } }] }]);
    assert.ok(got.status === 'success');
    assert.equal(asked.length, 1);
    assert.equal(searched.length, 1);
    assert.deepEqual([...read].sort(), [tools[2]!.slug, tools[0]!.slug, tools[0]!.slug, tools[0]!.slug]);
    assert.equal(got.reads, 4);
    assert.match(got.evidenceText, /me\/site[\s\S]*me\/shop[\s\S]*TypeError/);
  });
  await t.test('every page of a list is read without asking the model again, and added up', async () => {
    const page = (from: number, next?: string) => ({ runs: Array.from({ length: 5 }, (_, index) => ({ id: `r${from + index}`, minutes: 2 })), ...(next ? { next_page_token: next } : {}) });
    const before = { answer: answers[tools[0]!.slug], schema: tools[0]!.inputSchema };
    const pages = [page(0, 'p2'), page(5, 'p3'), page(10)];
    Object.defineProperty(answers, tools[0]!.slug, { configurable: true, enumerable: true, get: () => pages.shift() });
    Object.assign(tools[0]!, { inputSchema: { type: 'object', required: ['repo'], properties: { repo: { type: 'string' }, page_token: { type: 'string' } } } });
    const got = await run('How many minutes did all my runs take?', [{ toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' }, all: true }]);
    Object.defineProperty(answers, tools[0]!.slug, { configurable: true, enumerable: true, writable: true, value: before.answer });
    Object.assign(tools[0]!, { inputSchema: before.schema });
    assert.ok(got.status === 'success');
    assert.equal(asked.length, 1);
    assert.equal(read.length, 3);
    assert.match(got.evidenceText, /3 pages were read[\s\S]*exactly 15 items[\s\S]*r14/);
    assert.equal(got.all, true);
  });
  await t.test('one refused read among several keeps the others and is put right once', async () => {
    const got = await run('Runs and jobs', [{ toolSlug: tools[1]!.slug, arguments: { run: 'latest' }, also: [{ toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' } }] },
      { toolSlug: tools[1]!.slug, arguments: { run: 'r9' } }, { done: true }], tools[1]!.slug);
    assert.ok(got.status === 'success');
    assert.match(JSON.stringify(asked[1]), /The app refused this read: refused/);
    assert.match(got.evidenceText, /r9/);
  });
  await t.test('it ends when the answer is there, and when the same read would be made again', async () => {
    const first = { toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' }, then: 'open the run on GitHub' };
    await run('Runs', [first, { done: true }]);
    assert.equal(read.length, 1);
    await run('Runs', [first, first]);
    assert.equal(read.length, 1);
  });
  await t.test('a later read that fails keeps what is known and says what is not', async () => {
    const got = await run('Why did my build fail?', [{ toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' }, then: 'the failed jobs on GitHub' }, { toolSlug: tools[1]!.slug, arguments: { run: 'r9' } }, { done: true }], tools[1]!.slug);
    assert.ok(got.status === 'success');
    assert.match(got.evidenceText, /r9[\s\S]*it did not succeed\. Say what is therefore not known/);
  });
  await t.test('a read the app refuses is corrected with the reason it gave', async () => {
    const got = await run('Show the jobs of my run', [{ toolSlug: tools[1]!.slug, arguments: { run: 'latest' } }, { toolSlug: tools[0]!.slug, arguments: { repo: 'me/app' } }], tools[1]!.slug);
    assert.ok(got.status === 'success');
    assert.match(JSON.stringify(asked[1]), /The app refused this read: refused/);
    assert.deepEqual(read, [tools[1]!.slug, tools[0]!.slug]);
  });
  await t.test('the same tool refused twice, or nothing left to correct, ends with the refusal', async () => {
    const once = { toolSlug: tools[1]!.slug, arguments: { run: 'a' } };
    await assert.rejects(run('Jobs', [once, { ...once, arguments: { run: 'b' } }], tools[1]!.slug), /could not complete the read/);
    assert.equal(read.length, 2);
    await assert.rejects(run('Jobs', [once, { done: true }], tools[1]!.slug), /could not complete the read/);
    assert.equal(read.length, 1);
  });
});
