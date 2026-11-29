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
