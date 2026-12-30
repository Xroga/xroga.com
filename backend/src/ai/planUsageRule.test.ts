import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describePlanUsage } from './planUsageRule.js';
import type { EntitlementStatus } from './providerBudget.js';

const cycle: EntitlementStatus = {
  state: 'promotional_active', pacing: 'full_access', startsAt: '2026-12-22T15:13:00Z', endsAt: '2027-01-21T15:13:00Z', nextUnlockAt: null,
  capacityRemainingPercent: 84.1, availableNowPercent: 72, promotionActivationDeadline: '', requiresCard: false, autoChargesAtPromotionEnd: false,
};

test('the model is told the figures the meter shows, and nothing when they are unknown', () => {
  const text = describePlanUsage(cycle);
  assert.match(text, /promotional plan; 72% can be used now and 84% of the whole plan is left; the cycle ends 2027-01-21 15:13 UTC/);
  assert.equal(describePlanUsage({ ...cycle, availableNowPercent: null }), '');
});
