import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerBlock } from './answerBlocks';

test('a question offers its answers, and one line alone is no choice', () => {
  assert.deepEqual(answerBlock('choices', '- **Dubai** | the city\n2. Abu Dhabi\n'), { kind: 'choices', items: [{ label: 'Dubai', note: 'the city' }, { label: 'Abu Dhabi' }] });
  assert.equal(answerBlock('choices', 'Only one'), undefined);
});
