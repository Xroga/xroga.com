import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getProviderEntitlementStatus, resetProviderBudgetMemoryForTests, withProviderReservation } from './providerBudget.js';

const userId = '33333333-3333-4333-8333-333333333333';
const cancelled = () => Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });

async function remaining(releaseUncertain: boolean): Promise<number> {
  resetProviderBudgetMemoryForTests();
  await assert.rejects(withProviderReservation({
    userId, modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: 20_000, maximumOutputTokens: 4_000,
    ...(releaseUncertain ? { releaseUncertain: true } : {}),
    execute: async () => { throw cancelled(); },
  }));
  return (await getProviderEntitlementStatus(userId)).capacityRemainingPercent ?? -1;
}

test('a cancelled or timed-out call is held by default and given back when the caller releases uncertain outcomes', async () => {
  const held = await remaining(false);
  const released = await remaining(true);
  assert.ok(held < 100, 'default behaviour still holds the reservation for reconciliation');
  assert.equal(released, 100, 'releaseUncertain returns the whole reservation');
});
