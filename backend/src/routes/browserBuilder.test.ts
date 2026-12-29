import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import router, { builderLaneKey } from './browserBuilder.js';
import { builderStepLimits, builderStepMessages, builderStepSchema, readBuilderStep } from '../ai/browserBuilderStep.js';

const attempt = '10000000-0000-4000-8000-000000000001';

test('the server can close the route', async () => {
  const previous = process.env.XROGA_BROWSER_BUILDER;
  process.env.XROGA_BROWSER_BUILDER = 'off';
  const app = express(); app.use(express.json()); app.use('/api/browser-builder', router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/browser-builder/step`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step: 'plan', attempt, request: 'x' }) });
    assert.equal(response.status, 404);
  } finally {
    if (previous === undefined) delete process.env.XROGA_BROWSER_BUILDER; else process.env.XROGA_BROWSER_BUILDER = previous;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('the caller cannot choose the effort, spend limit or identity', () => {
  for (const extra of [{ reasoningMode: 'high' }, { maxTokens: 5 }, { userId: 'other' }, { model: 'x' }])
    // Left out rather than refused: a page from another release is still served, and nothing it adds is ever read.
    assert.deepEqual(builderStepSchema.parse({ step: 'plan', attempt, request: 'x', ...extra }), { step: 'plan', attempt, request: 'x' });
  assert.equal(builderStepSchema.safeParse({ step: 'repair', attempt, request: 'x', files: {}, failures: [] }).success, false);
  // A new product is thought about before it is written; a change to what exists starts at once.
  assert.equal(builderStepLimits({ step: 'write', attempt, request: 'x', plan: [] }).reasoningMode, 'high');
  assert.equal(builderStepLimits({ step: 'write', attempt, request: 'x', plan: [], files: { 'a.js': 'x' } }).reasoningMode, 'none');
  // The level is the request's own wording, raised only by the failures the client reports (two failed repairs -> high, four -> max).
  assert.equal(builderStepLimits({ step: 'repair', attempt, request: 'x', files: {}, failures: ['y'] }).reasoningMode, 'none');
  assert.equal(builderStepLimits({ step: 'repair', attempt, request: 'x', files: {}, failures: ['y'], effort: 'high' }).reasoningMode, 'high');
  assert.equal(builderStepLimits({ step: 'repair', attempt, request: 'x', files: {}, failures: ['y'], effort: 'max' }).reasoningMode, 'max');
});

test('a repair shows the model every file and problem, and only safe files are read back', () => {
  const text = builderStepMessages({ step: 'repair', attempt, request: 'Timer', files: { 'script.js': 'oops()' }, failures: ['Start does nothing'] })[1]!.content as string;
  assert.match(text, /Start does nothing/);
  assert.match(text, /oops\(\)/);
  const fence = '```';
  const reply = `${fence}javascript path=script.js\nstart();\n${fence}\n${fence}html path=../secret.html\n<p>x</p>\n${fence}`;
  assert.deepEqual(readBuilderStep('write', reply), { files: { 'script.js': 'start();' } });
  assert.deepEqual(readBuilderStep('plan', 'Here: ["Make the page", "Style it"]'), { plan: ['Make the page', 'Style it'] });
  assert.equal(readBuilderStep('plan', 'no list'), undefined);
  assert.deepEqual(readBuilderStep('write', 'no files'), { question: 'no files' });
});

test('only a signed-in account spends, from its own balance, through the existing reservation', () => {
  const source = readFileSync(new URL('./browserBuilder.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('authMiddleware, async') < source.indexOf('await withTenantModelReservation('));
  assert.ok(source.indexOf('await assertCanUseModel(context.userId') < source.indexOf('await withTenantModelReservation('));
  assert.match(source, /requireTenantContext\(req\.tenantContext\)/);
  assert.doesNotMatch(source, /getSupabaseAdmin|hello@xroga/);
});

test('a repository is given without secret, lock or built files, and written paths stay inside it', async () => {
  const { repositoryForBuilder, readBuilderStep } = await import('../ai/browserBuilderStep.js');
  const given = repositoryForBuilder(['src/app/[id]/page.tsx', '.env', '.env.example', 'package-lock.json', 'dist/a.js'].map(path => ({ path, content: 'x' })));
  assert.deepEqual(Object.keys(given.files).sort(), ['.env.example', 'src/app/[id]/page.tsx']);
  assert.equal(given.left, 2);
  const fence = '`'.repeat(3);
  const read = readBuilderStep('write', ['a/b.py', '../x', '.git/config'].map(path => `${fence}py path=${path}\n1\n${fence}`).join('\n'));
  assert.deepEqual(Object.keys((read as { files: Record<string, string> }).files), ['a/b.py']);
});

test('a file name written on the line below the fence is still read', async () => {
  const { readBuilderStep } = await import('../ai/browserBuilderStep.js');
  const fence = '`'.repeat(3);
  assert.deepEqual(readBuilderStep('write', `${fence}python\npath=main.py\nprint(1)\n${fence}`), { files: { 'main.py': 'print(1)' } });
});

test('a write or repair cut off at the output limit keeps its complete files; other cut replies are not used', async () => {
  const { readFinished } = await import('../ai/browserBuilderStep.js');
  const fence = '`'.repeat(3);
  const text = `${fence}js path=a.js\none();\n${fence}\n${fence}js path=b.js\ntw`;
  for (const step of ['write', 'repair'] as const) assert.deepEqual(readFinished(step, text, 'length'), { files: { 'a.js': 'one();' }, partial: true });
  assert.deepEqual(readFinished('write', text.slice(0, text.indexOf('\n' + fence + 'js path=b')), 'stop'), { files: { 'a.js': 'one();' } });
  assert.equal(readFinished('review', '["x"]', 'length'), undefined);
  assert.equal(readFinished('write', `${fence}js path=a.js\non`, 'length'), undefined);
  assert.equal(readFinished('write', text, 'content_filter'), undefined);
});

test('a reply cut off or without its receipt is asked again, and a refused request is not', async () => {
  const { replyWasCutOff } = await import('./browserBuilder.js');
  const after = Object.assign(new Error('x'), { code: 'MODEL_DESTINATION_DENIED', status: 400, type: 'xroga_model_redirect_denied_after_dispatch' });
  assert.equal(replyWasCutOff(after), true);
  assert.equal(replyWasCutOff(new TypeError('terminated')), true);
  assert.equal(replyWasCutOff(Object.assign(new Error('Connection error.'), { name: 'APIConnectionError' })), true);
  assert.equal(replyWasCutOff(Object.assign(new Error('x'), { cause: { code: 'ECONNRESET' } })), true);
  assert.equal(replyWasCutOff(Object.assign(new Error('x'), { code: 'MODEL_DESTINATION_DENIED', status: 400 })), false);
  assert.equal(replyWasCutOff(Object.assign(new Error('x'), { code: 'PROVIDER_BUDGET_EXHAUSTED' })), false);
  assert.equal(replyWasCutOff(new Error('Build cancelled')), false);
});

test('a second request on a step, and the thinking-off retry, get their own valid ledger keys, the same on a retried step', () => {
  const step = '2b0c6c1e-8d1f-4a4e-9b5a-0f6a1c2d3e4f';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const second = builderLaneKey(step, 'second'), direct = builderLaneKey(step, 'direct');
  assert.match(second, uuid); assert.match(direct, uuid);
  assert.notEqual(second, step); assert.notEqual(second, direct);
  assert.equal(builderLaneKey(step, 'second'), second);
});
