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
