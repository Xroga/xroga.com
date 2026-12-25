import { appLogo, appName } from './appLogos';
import { connectorPath } from './flowLinks';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowSteps } from './flowSteps';

test('each line is a step with an optional detail and branches', () => {
  assert.deepEqual(flowSteps('1. First message: lands in the CRM\n↓\n- Qualify -> Book call\nReport'), [
    { parts: ['First message'], detail: 'lands in the CRM' },
    { parts: ['Qualify', 'Book call'], detail: '' },
    { parts: ['Report'], detail: '' },
  ]);
  assert.deepEqual(flowSteps('\n  \n'), []);
  assert.deepEqual(flowSteps('पहला कदम: संदेश आता है'), [{ parts: ['पहला कदम'], detail: 'संदेश आता है' }]);
});

test('a step may carry its icon and tone', () => {
  assert.deepEqual(flowSteps('- {inbox green} Lead: arrives'), [{ icon: 'inbox', tone: 'green', parts: ['Lead'], detail: 'arrives' }]);
});

test('steps that happen side by side share one row', () => {
  assert.deepEqual(flowSteps('Payment: bank approves || Stock: reserve items\nConfirm'), [
    { parts: ['Payment'], detail: 'bank approves', also: [{ parts: ['Stock'], detail: 'reserve items' }] },
    { parts: ['Confirm'], detail: '' },
  ]);
});

test('a flow step names its apps for logos, and only short public domains are used', () => {
  const [first, second] = flowSteps('Shopify -> n8n: order created @ shopify.com, www.n8n.io\nStore: mail a@b.com about it @ a-very-long-secret-value-that-should-not-leave-the-page.example.com, deep.sub.domain.example.com');
  assert.deepEqual([first!.parts, first!.detail, first!.apps], [['Shopify', 'n8n'], 'order created', ['shopify.com', 'n8n.io']]);
  assert.equal(second!.apps, undefined);
  assert.equal(second!.detail, 'mail a@b.com about it');
});

test('connections go downward to the next node and sideways when it was dragged level or above', () => {
  assert.equal(connectorPath({ left: 0, top: 0, width: 100, height: 40 }, { left: 0, top: 80, width: 100, height: 40 }), 'M50 40C50 60 50 60 50 80');
  assert.match(connectorPath({ left: 0, top: 100, width: 100, height: 40 }, { left: 200, top: 0, width: 100, height: 40 }), /^M100 120C150 120 150 20 200 20$/);
});

test('well known products show their own logo, product subdomains are kept, and others get a readable name', () => {
  const [step] = flowSteps('Cloud Run -> Supabase: saves the order @ cloud.google.com, supabase.com');
  assert.deepEqual(step!.apps, ['cloud.google.com', 'supabase.com']);
  assert.deepEqual(step!.apps!.map(host => appLogo(host)?.title), ['Google Cloud', 'Supabase']);
  assert.equal(appName('slack.com'), 'Slack');
  assert.equal(appName('shop.co.uk'), 'Shop');
});

test('a stray picture note on a step is never shown', () => {
  const [first, second, third] = flowSteps('Inverter: also charges the battery @ solis inverter\nPanels: catch light @ find: roof solar panels\nCall: ring us @ 9 in the morning every single working day');
  assert.deepEqual([first!.detail, first!.apps], ['also charges the battery', undefined]);
  assert.equal(second!.detail, 'catch light');
  assert.equal(third!.detail, 'ring us @ 9 in the morning every single working day');
});
