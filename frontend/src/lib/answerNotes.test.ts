import assert from 'node:assert/strict';
import test from 'node:test';
import { repairAnswerMarkup } from './repairAnswer';

test('a bare bracketed working note is never shown, while task boxes, numbers and code are kept', () => {
  const text = 'Rent is high.\n\n[chart? no]\n\nSaving is low.\n\n[ ] task\n[1]\n```text\n[chart? no]\n```';
  const fixed = repairAnswerMarkup(text);
  assert.ok(!fixed.split('```')[0]!.includes('[chart? no]'));
  assert.ok(fixed.includes('[1]') && fixed.includes('[ ] task'));
  assert.ok(fixed.includes('```text\n[chart? no]\n```'));
});
