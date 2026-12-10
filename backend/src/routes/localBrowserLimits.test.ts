import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REQUEST_LIMITS } from './localBrowser.js';

// The extension fits every request to these numbers (stated in each run's allowance); they were 64 / 48,000 / 6,000 / 16,000 / 20 / 24 and must never be lowered
// below that, or a deployed extension that already sends more would be refused whole.
test('the request limits stay at or above the earlier numbers and are all positive integers', () => {
  const floor = { tools: 64, textChars: 48_000, descriptionChars: 6_000, argumentChars: 16_000, toolCalls: 20, contentParts: 24 };
  for (const [key, min] of Object.entries(floor)) {
    const value = REQUEST_LIMITS[key as keyof typeof REQUEST_LIMITS];
    assert.ok(Number.isInteger(value) && value >= min, `${key} is ${value}`);
  }
});
