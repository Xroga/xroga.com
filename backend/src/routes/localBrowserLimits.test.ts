import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLUGIN_SUMMARY_CHARS, PLUGIN_TEXT_CHARS, REQUEST_LIMITS, pluginActionSummary } from './localBrowser.js';

// The extension fits every request to these numbers (stated in each run's allowance); they were 64 / 48,000 / 6,000 / 16,000 / 20 / 24 and must never be lowered
// below that, or a deployed extension that already sends more would be refused whole.
test('the request limits stay at or above the earlier numbers and are all positive integers', () => {
  const floor = { tools: 64, textChars: 48_000, descriptionChars: 6_000, argumentChars: 16_000, toolCalls: 20, contentParts: 24 };
  for (const [key, min] of Object.entries(floor)) {
    const value = REQUEST_LIMITS[key as keyof typeof REQUEST_LIMITS];
    assert.ok(Number.isInteger(value) && value >= min, `${key} is ${value}`);
  }
});

// Security re-review 2026-12-24: the agent-written request on an approval card was unbounded, so a long one could push the app name out of view.
test('an approval summary is bounded and always names the app', () => {
  assert.equal(pluginActionSummary('Create the draft post', 'WordPress'), 'Create the draft post (WordPress)');
  const long = pluginActionSummary(`Create the draft post ${'and more words '.repeat(500)}`, 'WordPress');
  assert.ok(long.length <= PLUGIN_SUMMARY_CHARS, String(long.length));
  assert.ok(long.endsWith('… (WordPress)'), long.slice(-30));
  assert.ok(long.startsWith('Create the draft post'));
  assert.equal(pluginActionSummary('line one\n\n  line two', 'Gmail'), 'line one line two (Gmail)');
});

test('connected-app search phrases and requests stay generous but bounded', () => {
  assert.ok(Number.isInteger(PLUGIN_TEXT_CHARS) && PLUGIN_TEXT_CHARS >= 2_000 && PLUGIN_TEXT_CHARS <= 20_000, String(PLUGIN_TEXT_CHARS));
});
