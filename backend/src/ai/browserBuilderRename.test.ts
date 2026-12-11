import assert from 'node:assert/strict';
import test from 'node:test';
import { readBuilderStep, renamed } from './browserBuilderStep.js';

test('a rename block replaces whole words in every file, without rewriting them', () => {
  const files = { 'a.js': 'function total() {}\nconst totalPrice = total();', 'b.js': 'import { total } from "./a.js";' };
  const read = readBuilderStep('write', '```rename\ntotal sum\n```', files) as { files: Record<string, string> };
  assert.equal(read.files['a.js'], 'function sum() {}\nconst totalPrice = sum();');
  assert.equal(read.files['b.js'], 'import { sum } from "./a.js";');
  assert.equal(renamed('.card .card-title', [['card', 'tile']]), '.tile .card-title');
});
