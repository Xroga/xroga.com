import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRECT_RESEARCH_SYSTEM } from './prompts.js';
import { marketPriceRule } from './nativeOpenUiPrompt.js';

test('a quick market price lookup is also told to put the live chart first', () => {
  assert.ok(DIRECT_RESEARCH_SYSTEM.includes(marketPriceRule));
  assert.match(DIRECT_RESEARCH_SYSTEM, /code block marked calculator/);
});
