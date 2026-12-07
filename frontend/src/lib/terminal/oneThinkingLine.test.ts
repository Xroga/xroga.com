import assert from 'node:assert/strict';
import test from 'node:test';
import { CLIENT_THOUGHT } from './clientSteps';
import { buildProcessingStream } from './processingStream';

const row = (id: string, label: string, status: 'active' | 'complete') => ({ id, label, status }) as unknown as Parameters<typeof buildProcessingStream>[0][number];

test('a still-open Thinking line gives way to the line that is working now', () => {
  const entries = buildProcessingStream([row(CLIENT_THOUGHT, 'Thinking', 'active'), row('run-still-working', 'Still working on your answer', 'active')], true);
  assert.deepEqual(entries.map(entry => 'text' in entry ? entry.text : ''), ['Still working on your answer']);
});

test('Thinking alone is still shown', () => {
  assert.equal(buildProcessingStream([row(CLIENT_THOUGHT, 'Thinking', 'active')], true).length, 1);
});
