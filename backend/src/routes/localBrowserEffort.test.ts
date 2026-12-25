import assert from 'node:assert/strict';
import test from 'node:test';
import { browserTurnPolicy, defaultBrowserEffort } from './localBrowser.js';

test('a browser turn does not reason unless the server or the request says otherwise', () => {
  assert.equal(defaultBrowserEffort({}), 'none');
  assert.equal(browserTurnPolicy(undefined, {}).effort, 'none');
  assert.equal(browserTurnPolicy('max', {}).effort, 'max');
  assert.equal(browserTurnPolicy('none', {}).effort, 'none');
});

test('the rollback switch sets what an unspecified turn gets, and an unknown word is ignored', () => {
  assert.equal(defaultBrowserEffort({ XROGA_BROWSER_REASONING_DEFAULT: 'none' }), 'none');
  assert.equal(defaultBrowserEffort({ XROGA_BROWSER_REASONING_DEFAULT: 'max' }), 'max');
  assert.equal(defaultBrowserEffort({ XROGA_BROWSER_REASONING_DEFAULT: 'medium' }), 'none');
});

test('more reasoning gets more output room, more spend ceiling and more time', () => {
  const none = browserTurnPolicy('none', {});
  const high = browserTurnPolicy('high', {});
  const max = browserTurnPolicy('max', {});
  assert.ok(none.maxTokens < high.maxTokens && high.maxTokens < max.maxTokens);
  assert.ok(none.ceilingMicros < high.ceilingMicros && high.ceilingMicros < max.ceilingMicros);
  assert.ok(none.timeoutMs < high.timeoutMs && high.timeoutMs < max.timeoutMs);
  // Not below what the extension asks for on an ordinary turn (outputRoom('none')): a smaller number here cuts replies off.
  assert.equal(none.maxTokens, 48_000);
});

test('a long conversation is never refused for the small ceiling of a turn without reasoning', async () => {
  const { browserTurnCeiling } = await import('./localBrowser.js');
  const none = browserTurnPolicy('none', {});
  // The floor is the original 3,000 micro-USD (it was padded to 10,000 with no spending decision; restored by the 2026-12-24 security re-review).
  assert.equal(none.ceilingMicros, 3_000);
  // A short request is held at exactly its own reservation (what 48,000 output tokens may cost), not padded above it.
  const { estimateProviderReservationMicroUsd } = await import('../ai/providerBudget.js');
  const shortReservation = estimateProviderReservationMicroUsd({ modelId: 'deepseek_v4_1_flash_1017', estimatedInputTokens: Math.ceil(20_000 / 3), maximumOutputTokens: none.maxTokens });
  assert.equal(browserTurnCeiling(none.ceilingMicros, 20_000, none.maxTokens), shortReservation);
  assert.ok(shortReservation < 10_000, String(shortReservation));
  // A tiny call (the 512-token picture probe) stays at the floor.
  assert.equal(browserTurnCeiling(none.ceilingMicros, 2_000, 512), 3_000);
  // a 220 KB history reserved more than 3,000 micro-USD and used to be denied; its ceiling now covers its own reservation
  const long = browserTurnCeiling(none.ceilingMicros, 300_000, none.maxTokens);
  assert.ok(long > none.ceilingMicros);
  // and it never rises above the high ceiling
  assert.ok(browserTurnCeiling(none.ceilingMicros, 8_000_000, none.maxTokens) <= browserTurnPolicy('high', {}).ceilingMicros);
});
