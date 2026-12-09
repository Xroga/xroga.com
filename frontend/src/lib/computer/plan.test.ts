import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProcessingStream, groupStream } from '../terminal/processingStream';
import { adaptTerminalEvent } from '../terminal/terminalEventAdapter';
import { presentTerminalEvent } from '../terminal/activityPresentation';

const row = (index: number, text: string, planStatus: string, at: number) => presentTerminalEvent(adaptTerminalEvent('progress', {
  agent: 'session', status: 'reasoning_summary', activityId: `computer-plan-${index}`, message: text, swarmActivity: text, planStep: true, planStatus,
}, { fromSeq: at })[0]!);

test('plan lines the worker reports keep their own status, so the card ticks them off one by one', () => {
  const rows = [row(0, 'Find the invoice', 'done', 1), row(1, 'Save it in Documents', 'active', 2), row(2, 'Check it opens', 'pending', 3)];
  const stream = groupStream(buildProcessingStream(rows, true));
  const plan = stream.find(entry => entry.type === 'plan');
  assert.ok(plan && plan.type === 'plan');
  assert.deepEqual(plan.steps.map(step => step.planStatus), ['done', 'active', 'pending']);
  assert.deepEqual(plan.steps.map(step => step.text), ['Find the invoice', 'Save it in Documents', 'Check it opens']);
});
