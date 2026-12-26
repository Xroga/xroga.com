import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./AgentSoftwareExecutor.ts', import.meta.url), 'utf8');

test('no Agent construction carries an iteration ceiling, and tool calls of one reply may run together', () => {
  assert.doesNotMatch(source, /SOFTWARE_AGENT_MAX_ITERATIONS/);
  assert.doesNotMatch(source, /maxIterations:/);
  const constructions = source.match(/new Agent\(\{/g) ?? [];
  const parallel = source.match(/maxParallelToolCalls:\s*Number\.MAX_SAFE_INTEGER/g) ?? [];
  assert.equal(constructions.length, 2);
  assert.equal(parallel.length, constructions.length);
});

test('each tool execution logs only the step, tool name and argument key names', () => {
  const at = source.indexOf('[software-agent-step]');
  assert.ok(at > 0);
  const line = source.slice(at, at + 220);
  assert.match(line, /argKeys/);
  assert.doesNotMatch(line, /JSON\.stringify\(arg\b|JSON\.stringify\(args/);
});
