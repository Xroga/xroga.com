import assert from 'node:assert/strict';
import test from 'node:test';
import { calculator, calculatorValues } from './answerBlocks';

// A real block the writer produced: results without "=", camelCase names and a divide-by-zero guard.
const LOAN = [
  'principal | Loan amount | 20000 | dollars',
  'annualRate | Annual interest rate | 9 | percent',
  'years | Loan term | 4 | years',
  'monthlyRate | Monthly rate | annualRate / 100 / 12 | decimal',
  'payments | Number of payments | years * 12 | months',
  'payment | Monthly payment | monthlyRate == 0 ? principal / payments : principal * monthlyRate / (1 - (1 + monthlyRate) ^ (-payments)) | dollars',
  'totalInterest | Total interest | payment * payments - principal | dollars',
].join('\n');

test('results written without "=" are calculated, not read as inputs', () => {
  const found = calculator(LOAN)!;
  assert.deepEqual(found.inputs.map(input => input.name), ['principal', 'annualrate', 'years']);
  const values = calculatorValues(found.inputs, found.results, {})!;
  assert.equal(values.payments, 48);
  assert.ok(Math.abs(values.payment! - 497.70) < 0.01);
  assert.ok(Math.abs(values.totalinterest! - 3889.64) < 0.1);
});
