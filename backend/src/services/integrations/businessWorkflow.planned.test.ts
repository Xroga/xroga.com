import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plannedWorkflowSteps } from './businessWorkflow.js';

test('planner steps in any language are used when each is a piece of the message', () => {
  const message = 'Asana mein "Launch plan" task banao, phir Slack #general par batao ki task ban gaya';
  const steps = plannedWorkflowSteps(message, [
    { kind: 'action', request: 'Asana mein "Launch plan" task banao' },
    { kind: 'action', request: 'Slack #general par batao ki task ban gaya', usesPrevious: true },
  ]);
  assert.deepEqual(steps?.map(step => [step.kind, step.dependsOnPrevious]), [['action', false], ['action', true]]);
});

test('a planner step the person never wrote is refused, so values always come from the person', () => {
  assert.equal(plannedWorkflowSteps('list my Asana tasks and post them to Slack', [
    { kind: 'read', request: 'list my Asana tasks' },
    { kind: 'action', request: 'send them to boss@example.com' },
  ]), null);
  assert.equal(plannedWorkflowSteps('list my Asana tasks', [{ kind: 'read', request: 'list my Asana tasks' }]), null);
});

test('read then act in one message becomes a workflow instead of a refusal', () => {
  const steps = plannedWorkflowSteps('Find my overdue ClickUp tasks and post them to Slack #team', [
    { kind: 'read', request: 'Find my overdue ClickUp tasks' },
    { kind: 'action', request: 'post them to Slack #team', usesPrevious: true },
  ]);
  assert.equal(steps?.length, 2);
  assert.equal(steps?.[1]?.dependsOnPrevious, true);
});
