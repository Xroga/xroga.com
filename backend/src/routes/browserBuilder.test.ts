import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import router from './browserBuilder.js';
import { builderStepLimits, builderStepMessages, builderStepSchema, readBuilderStep } from '../ai/browserBuilderStep.js';

const attempt = '10000000-0000-4000-8000-000000000001';

test('the route does not exist unless the server names an account', async () => {
  const previous = process.env.XROGA_BROWSER_BUILDER_OWNER;
  delete process.env.XROGA_BROWSER_BUILDER_OWNER;
  const app = express(); app.use(express.json()); app.use('/api/browser-builder', router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/browser-builder/step`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step: 'plan', attempt, request: 'x' }) });
    assert.equal(response.status, 404);
  } finally {
    if (previous !== undefined) process.env.XROGA_BROWSER_BUILDER_OWNER = previous;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('the caller cannot choose the effort, spend limit or identity', () => {
  for (const extra of [{ reasoningMode: 'high' }, { maxTokens: 5 }, { userId: 'other' }, { model: 'x' }])
    assert.equal(builderStepSchema.safeParse({ step: 'plan', attempt, request: 'x', ...extra }).success, false);
  assert.equal(builderStepSchema.safeParse({ step: 'repair', attempt, request: 'x', files: {}, failures: [] }).success, false);
  assert.equal(builderStepLimits({ step: 'write', attempt, request: 'x', plan: [] }).reasoningMode, 'none');
  assert.equal(builderStepLimits({ step: 'repair', attempt, request: 'x', files: {}, failures: ['y'] }).reasoningMode, 'high');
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
  assert.equal(readBuilderStep('write', 'no files'), undefined);
});

test('spending goes through the existing reservation and the founder check comes first', () => {
  const source = readFileSync(new URL('./browserBuilder.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('if (!await verifyFounder())') < source.indexOf('await withTenantModelReservation('));
  assert.match(source, /'hello@xroga\.com'/);
  assert.match(source, /currentLevel === 'aal2'/);
  assert.doesNotMatch(source, /getSupabaseAdmin/);
});
