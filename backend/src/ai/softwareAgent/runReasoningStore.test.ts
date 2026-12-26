import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RunReasoningStore, flattenUnreasonedToolRounds } from './runReasoningStore.js';
import { InMemorySoftwareAgentCheckpointStore, type SoftwareAgentCheckpoint } from './softwareAgentCheckpoint.js';
import { createAgentEvidence } from './createAgentEvidence.js';

test('two runs that receive the same provider tool-call id never see each other\'s reasoning', () => {
  const store = new RunReasoningStore();
  store.keep('run:a', ['call_1'], 'thought of A');
  store.keep('run:b', ['call_1'], 'thought of B');
  assert.equal(store.find('run:a', [{ id: 'call_1' }]), 'thought of A');
  assert.equal(store.find('run:b', [{ id: 'call_1' }]), 'thought of B');
  assert.equal(store.find('run:c', [{ id: 'call_1' }]), undefined);
});

test('completion evicts the run and leaves other runs alone; there is no entry-count cap', () => {
  const store = new RunReasoningStore();
  for (let i = 0; i < 6_000; i += 1) store.keep('run:a', [`id${i}`], `t${i}`);
  store.keep('run:b', ['x'], 'keep me');
  assert.equal(store.find('run:a', [{ id: 'id0' }]), 't0'); // an old entry survives a large run
  store.evict('run:a');
  assert.equal(store.has('run:a'), false);
  assert.equal(store.find('run:a', [{ id: 'id0' }]), undefined);
  assert.equal(store.find('run:b', [{ id: 'x' }]), 'keep me');
});

test('a resumed run gets its reasoning back through the durable checkpoint', async () => {
  const before = new RunReasoningStore();
  before.keep('run:r1', ['call_9'], 'deep thought');
  const checkpoint: SoftwareAgentCheckpoint = {
    schemaVersion: '1.0.0', runId: 'r1', projectId: null, repository: null, baseFingerprint: 'base', changes: [],
    evidence: createAgentEvidence(), status: 'active', blockers: [], failureCode: null, updatedAt: new Date().toISOString(),
    modelReasoning: before.snapshot('run:r1')!,
  };
  const durable = new InMemorySoftwareAgentCheckpointStore();
  await durable.save(checkpoint);
  before.evict('run:r1'); // process restart: memory is gone
  const after = new RunReasoningStore();
  assert.equal(after.find('run:r1', [{ id: 'call_9' }]), undefined);
  after.hydrate('run:r1', (await durable.load('r1'))!.modelReasoning);
  assert.equal(after.find('run:r1', [{ id: 'call_9' }]), 'deep thought');
});

test('malformed or missing saved reasoning degrades to nothing kept', () => {
  const store = new RunReasoningStore();
  for (const bad of [undefined, null, 'x', ['a'], { id: 5 }]) store.hydrate('run:z', bad);
  assert.equal(store.has('run:z'), false);
});

test('rounds whose reasoning was lost are flattened to text once; rounds that kept it are untouched', () => {
  const messages = [
    { role: 'user', content: 'go' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'lost', function: { name: 'project_read_files', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'lost', content: 'file text' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'kept', function: { name: 'git_diff', arguments: '{}' } }], reasoning_content: 'r' },
    { role: 'tool', tool_call_id: 'kept', content: 'diff' },
  ];
  const out = flattenUnreasonedToolRounds(messages);
  assert.equal(out[1]!.tool_calls, undefined);
  assert.match(String(out[1]!.content), /project_read_files/);
  assert.equal(out[2]!.role, 'user');
  assert.match(String(out[2]!.content), /file text/);
  assert.deepEqual(out[3], messages[3]);
  assert.deepEqual(out[4], messages[4]);
});
