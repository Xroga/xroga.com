import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNativeWorkbook } from './nativeOfficeContent.js';

const table = '| Fruit | Price (USD) |\n| --- | --- |\n| Apple | 0.50 |\n| Banana | 0.25 |\n';
const withFormulas = (lines: string) => `${table}\n## Formulas\n${lines}\n`;

test('formulas that only restate a cell still give a downloadable sheet', () => {
  const sheet = parseNativeWorkbook(withFormulas('- B2: =0.50\n- B3: =0.25'));
  assert.deepEqual(sheet?.rows, [['Apple', 0.5], ['Banana', 0.25]]);
});

test('a constant that contradicts its cell, and a request for formulas without any, are still refused', () => {
  assert.equal(parseNativeWorkbook(withFormulas('- B2: =9')), undefined);
  assert.equal(parseNativeWorkbook(withFormulas('- B2: =0.50'), true), undefined);
  assert.equal(parseNativeWorkbook(withFormulas('- A2: =HYPERLINK("x")')), undefined);
});
