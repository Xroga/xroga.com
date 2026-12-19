import assert from 'node:assert/strict';
import test from 'node:test';
import { withSentEstimate } from './openaiCompat.js';
import { finishFailedProviderReservation, reserveProviderBudget, resetProviderBudgetMemoryForTests } from './providerBudget.js';

const messages = [{ role: 'user', content: 'x'.repeat(4_000) }];

test('a request that left and was stopped before any answer is charged for what was sent', () => {
  const stopped = withSentEstimate(new Error('Request was aborted.'), true, 'deepseek_v4_1_flash_1017', messages) as Error & { xrogaStreamed?: { inputTokens: number; outputTokens: number } };
  assert.equal(stopped.xrogaStreamed?.outputTokens, 0);
  assert.ok((stopped.xrogaStreamed?.inputTokens ?? 0) >= 1_000);
});

test('nothing is charged for a request that never left, or one the provider answered with a status', () => {
  assert.equal((withSentEstimate(new Error('guard'), false, 'deepseek_v4_1_flash_1017', messages) as { xrogaStreamed?: unknown }).xrogaStreamed, undefined);
  const refused = Object.assign(new Error('Bad gateway'), { status: 502 });
  assert.equal((withSentEstimate(refused, true, 'deepseek_v4_1_flash_1017', messages) as { xrogaStreamed?: unknown }).xrogaStreamed, undefined);
});

test('a stopped request settles for its input and no longer stays held for reconciliation', async () => {
  resetProviderBudgetMemoryForTests();
  const userId = 'stop-before-first-byte';
  const held = await reserveProviderBudget({ userId, modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: 1_000, maximumOutputTokens: 100_000 });
  const stopped = withSentEstimate(new Error('Request was aborted.'), true, 'deepseek_v4_1_flash_1017', messages);
  await finishFailedProviderReservation({ userId, reservation: held, error: stopped });
  const again = await reserveProviderBudget({ userId, modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: 1_000, maximumOutputTokens: 100_000 });
  assert.ok(again.id !== held.id);
});
