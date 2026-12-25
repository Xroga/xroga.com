import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileFormula } from './answerFormula';
import { answerBlock, calculatorValues } from './answerBlocks';

test('formulas follow arithmetic order and accept only known names and functions', () => {
  assert.equal(compileFormula('2 + 3 * 4 ^ 2')!({}), 50);
  assert.equal(compileFormula('-(a + b) / 2')!({ a: 4, b: 6 }), -5);
  assert.equal(compileFormula('round(max(a, 3.14159), 2)')!({ a: 1 }), 3.14);
  for (const bad of ['alert(1)', 'a.b', 'constructor', '1 +', '(1', 'x[0]', 'process.exit()']) {
    const formula = compileFormula(bad);
    assert.ok(!formula || (() => { try { formula({}); return false; } catch { return true; } })(), bad);
  }
});

test('a loan calculator block draws inputs and live results', () => {
  const block = answerBlock('calculator', 'amount | Loan amount | 2,000,000 | Rs\nrate | Yearly interest | 18 | %\nyears | Years | 5\n'
    + '= monthly | Monthly payment | amount * (rate/1200) / (1 - (1 + rate/1200) ^ (-years*12)) | Rs\n= total | Total repaid | monthly * years * 12 | Rs');
  assert.ok(block?.kind === 'calculator');
  const values = calculatorValues(block.inputs, block.results, { amount: 2000000, rate: 18, years: 5 })!;
  assert.equal(Math.round(values.monthly!), 50787);
  assert.equal(Math.round(values.total!), Math.round(values.monthly! * 60));
  assert.equal(Math.round(calculatorValues(block.inputs, block.results, { amount: 1000000, rate: 18, years: 5 })!.monthly!), 25393);
});

test('a calculator with an unknown name, a bad number or no result is not drawn', () => {
  assert.equal(answerBlock('calculator', 'a | A | 1\n= b | B | a + missing'), undefined);
  assert.equal(answerBlock('calculator', 'a | A | lots\n= b | B | a'), undefined);
  assert.equal(answerBlock('calculator', 'a | A | 1'), undefined);
});
