import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellNumber, compareCells } from './SortableAnswerTable';

test('figures sort as numbers and words as words', () => {
  assert.equal(cellNumber('Rs 1,200'), 1200);
  assert.equal(cellNumber('45%'), 45);
  assert.equal(cellNumber('Model 3 Long Range'), undefined);
  assert.deepEqual(['Rs 900', 'Rs 1,200', 'Rs 45'].sort(compareCells), ['Rs 45', 'Rs 900', 'Rs 1,200']);
  assert.deepEqual(['Pear', 'apple', 'Banana'].sort(compareCells), ['apple', 'Banana', 'Pear']);
});
