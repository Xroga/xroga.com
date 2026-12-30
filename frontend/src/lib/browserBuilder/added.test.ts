import test from 'node:test';
import assert from 'node:assert/strict';
import { withAdded } from './loop';
import type { BuildSession } from './loop';

const base = { id: 'b', request: 'A bakery site', status: 'planning', plan: [], files: {} } as unknown as BuildSession;

test('words added before anything is written are planned together with the request', () => {
  const next = withAdded(base, ['add an order form']);
  assert.equal(next.status, 'planning');
  assert.match(next.request, /^A bakery site[\s\S]*- add an order form$/);
});

test('words added after files exist carry on from those files', () => {
  const next = withAdded({ ...base, status: 'checking', files: { 'index.html': '<p>' } } as BuildSession, ['make it blue']);
  assert.equal(next.status, 'writing');
  assert.deepEqual(next.written, ['index.html']);
});
