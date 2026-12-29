import test from 'node:test';
import assert from 'node:assert/strict';
import { largestHolders, startMemoryReport, type SampledNode } from './memoryReport.js';

const node = (functionName: string, url: string, line: number, selfSize: number, children: SampledNode[] = []): SampledNode =>
  ({ callFrame: { functionName, url, lineNumber: line }, selfSize, children });

test('the largest holders are named by code location, added up across call paths', () => {
  const MB = 1024 * 1024;
  const head = node('(root)', '', -1, 0, [
    node('keep', 'file:///app/backend/dist/lib/cache.js', 9, 3 * MB, [node('keep', 'file:///app/backend/dist/lib/cache.js', 9, 2 * MB)]),
    node('', 'file:///app/node_modules/thing/index.js', 0, MB),
  ]);
  assert.deepEqual(largestHolders(head), ['5.0 MB keep dist/lib/cache.js:10', '1.0 MB (anonymous) node_modules/thing/index.js:1']);
  assert.equal(largestHolders(head, 1).length, 1);
});

test('starting and stopping the report leaves nothing running', () => {
  startMemoryReport()();
});
