import assert from 'node:assert/strict';
import test from 'node:test';
import { builderStepSchema } from './browserBuilderStep.js';

// A package's documentation read for a build (the MCP SDK's is about 19,000 characters) was refused as "not valid"
// because the notes allowed only 12,000, so the whole build stopped before any file was written.
test('a write step carries documentation notes longer than twelve thousand characters', () => {
  const step = { step: 'write', attempt: '3f2b8a5e-5d3c-4a39-9a55-0d5c3b7f9c11', request: 'Build an MCP server', plan: ['Write it'], notes: 'docs '.repeat(200_000) };
  const parsed = builderStepSchema.safeParse(step);
  assert.equal(parsed.success, true, parsed.success ? '' : JSON.stringify(parsed.error.issues));
});
