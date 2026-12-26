import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookInRepository } from './browserBuilderStep.js';

test('a search with no matching name picks the files that use the words most, exact phrase first', () => {
  const files = [
    { path: 'a.txt', content: 'nothing here' },
    { path: 'b.txt', content: 'the shipping cost is added. shipping cost rules.' },
    { path: 'c.txt', content: 'cost of shipping is zero' },
  ];
  assert.deepEqual(Object.keys(lookInRepository(files, [], ['shipping cost'])), ['b.txt', 'c.txt']);
});
