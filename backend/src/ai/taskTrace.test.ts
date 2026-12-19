import test from 'node:test';
import assert from 'node:assert/strict';
import { stepTraceRecord, traceIdFrom } from './taskTrace.js';

test('a usable trace id is kept and anything else gets a fresh one', () => {
  assert.equal(traceIdFrom('b3f1c2d4-1111-2222-3333-444455556666'), 'b3f1c2d4-1111-2222-3333-444455556666');
  assert.notEqual(traceIdFrom('x'), 'x');
  assert.notEqual(traceIdFrom('bad id with spaces and a <script>'), 'bad id with spaces and a <script>');
  assert.match(traceIdFrom(undefined), /^[0-9a-f-]{36}$/);
});

test('the step record shows where the time went and never carries text', () => {
  const record = stepTraceRecord({
    traceId: 'abc12345', step: 'write', effort: 'none', startedAt: 1_000, firstModelAt: 21_000, firstFileAt: 25_000, modelCalls: 2,
    reasoningOnlyStops: 1, outcome: 'ok', inputTokens: 900, outputTokens: 40, reasoningTokens: 0, thoughtCharacters: 0, answerCharacters: 5_000, now: 61_000,
  });
  assert.deepEqual(record, {
    traceId: 'abc12345', step: 'write', effort: 'none', outcome: 'ok', firstModelByteMs: 20_000, firstFileMs: 24_000, totalMs: 60_000,
    modelCalls: 2, reasoningOnlyStops: 1, inputTokens: 900, outputTokens: 40, reasoningTokens: 0, thoughtCharacters: 0, answerCharacters: 5_000,
  });
  const none = stepTraceRecord({ traceId: 'abc12345', step: 'plan', startedAt: 1, firstModelAt: 0, firstFileAt: 0, modelCalls: 0, reasoningOnlyStops: 0, outcome: 'cancelled', thoughtCharacters: 0, answerCharacters: 0, now: 5 });
  assert.equal(none.firstFileMs, null);
  assert.equal(none.inputTokens, null);
});
