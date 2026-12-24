import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { readBusinessData } from './businessRead.js';
import { prepareBusinessAction } from './businessAction.js';
import { splitExplicitBusinessWorkflow } from './businessWorkflow.js';
import { readBuilderStep, MAX_BUILDER_APP_READS } from '../../ai/browserBuilderStep.js';
import { CapabilityRegistry } from '../../ai/universal/capabilityRegistry.js';
import { businessReadCapability } from '../../capabilities/modules/businessRead.js';
import { businessActionCapability } from '../../capabilities/modules/businessAction.js';

const owner = '22222222-2222-4222-8222-222222222222';
const LONG = `${'Here is a lot of background about our quarter, our launches and what customers told us. '.repeat(20)}Now find the invoices from Acme in my Gmail.`;

test('a long request is not refused for its length before reaching connected apps', async () => {
  assert.ok(LONG.length > 1_500);
  const context = createTenantContext({ userId: owner, via: 'remote_getuser' });
  // Without provider credentials the call still fails, but later and for that reason, never for the length of the request.
  for (const attempt of [
    readBusinessData({ userId: owner, tenantContext: context, useCase: LONG }),
    prepareBusinessAction({ userId: owner, tenantContext: context, useCase: LONG }),
  ]) {
    await assert.rejects(attempt, (error: { code?: string; message?: string }) => {
      assert.notEqual(error.code, 'INVALID_BUSINESS_READ_REQUEST');
      assert.notEqual(error.code, 'INVALID_BUSINESS_ACTION_REQUEST');
      assert.doesNotMatch(String(error.message), /between 2 and 500 characters/);
      return true;
    });
  }
});

test('a long multi-step app request still splits into its steps, beyond the old four-step cap', () => {
  const steps = splitExplicitBusinessWorkflow(`find the open deals in HubSpot
list my unread Gmail threads
check today's events in Google Calendar
search Notion for the launch plan
get the latest Stripe payouts
send a summary to my Slack channel #ops that covers ${'each deal, each thread, each event and each payout in plain words, '.repeat(12)}and ends with the three things to do today`);
  assert.ok((steps?.at(-1)?.request.length ?? 0) > 500);
  assert.equal(steps?.length, 6);
  assert.deepEqual(steps?.map((step) => step.kind), ['read', 'read', 'read', 'read', 'read', 'action']);
});

test('a builder lookup can ask several connected apps at once', () => {
  const lines = ['app: list my Shopify products', 'app: read the Stripe payouts for this month', 'app: get the Airtable inventory table'];
  const reply = readBuilderStep('write', '```need\n' + lines.join('\n') + '\n```');
  assert.ok(reply && 'need' in reply);
  assert.equal((reply as { need: { app?: string[] } }).need.app?.length, 3);
  assert.ok(MAX_BUILDER_APP_READS >= 3);
});

test('connected-app capabilities are always shown to the planner, whatever words the request uses', () => {
  const registry = new CapabilityRegistry();
  registry.register(businessReadCapability);
  registry.register(businessActionCapability);
  for (let index = 0; index < 60; index += 1) {
    registry.register({ ...businessReadCapability, id: `filler.capability-${index}` as never, title: `Filler ${index}`, description: 'Unrelated filler capability', discovery: undefined });
  }
  const shown = registry.forPlanner('put the numbers from this morning into the team sheet').map((item) => item.id);
  assert.ok(shown.includes(businessReadCapability.id));
  assert.ok(shown.includes(businessActionCapability.id));
});

test('independent workflow reads are grouped to run at the same time; a dependent step waits', async () => {
  const { independentReadBatch } = await import('./businessWorkflowRuns.js');
  const steps = [
    { kind: 'read' as const, request: 'find the open deals in HubSpot', dependsOnPrevious: false },
    { kind: 'read' as const, request: 'list my unread Gmail threads', dependsOnPrevious: false },
    { kind: 'read' as const, request: 'check today\'s events in Google Calendar', dependsOnPrevious: false },
    { kind: 'read' as const, request: 'read the notes for those deals', dependsOnPrevious: true },
    { kind: 'action' as const, request: 'send them to my Slack channel', dependsOnPrevious: true },
  ];
  assert.deepEqual(independentReadBatch(steps, 0), [0, 1, 2]);
  assert.deepEqual(independentReadBatch(steps, 3), [3]);
  assert.deepEqual(independentReadBatch(steps, 4), []);
});

test('the read and action selectors receive the current time so relative dates become real dates', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const file of ['businessRead.ts', 'businessAction.ts']) {
    const source = await readFile(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.match(source, /currentTime:\s*new Date\(\)\.toISOString\(\)/, `${file} sends currentTime`);
    assert.match(source, /currentTime is the real current time \(UTC\)/, `${file} tells the selector how to use it`);
  }
});

test('the read selector is told to honour a requested count and order', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('./businessRead.ts', import.meta.url), 'utf8');
  assert.match(source, /names a count or an order .* limit\/page-size and sort arguments/);
});
