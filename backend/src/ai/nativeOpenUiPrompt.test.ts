import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeWrittenPrompt } from './nativeOpenUiPrompt.js';

test('the answer is told to show figures people compare and to give each pasteable piece its own writing card', () => {
  for (const text of [nativeWrittenPrompt(false), nativeWrittenPrompt(true)]) {
    assert.match(text, /quantities, prices, totals or other figures the reader will compare or check/);
    assert.match(text, /each part in its own writing fence/);
    assert.match(text, /never marked text/);
    assert.doesNotMatch(text, /in one code block marked text/);
  }
});
