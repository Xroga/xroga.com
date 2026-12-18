import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEdit } from './builderEdits.js';

const file = 'function total(items) {\n  let sum = 0;\n  for (const item of items) {\n    sum += item.price;\n  }\n  return sum;\n}';

test('a skipped middle is kept and both ends are changed', () => {
  assert.deepEqual(applyEdit(file, { search: '  let sum = 0;\n...\n  return sum;', replace: '  let sum = 1;\n...\n  return sum - 1;' }),
    { content: file.replace('sum = 0', 'sum = 1').replace('return sum;', 'return sum - 1;') });
});

test('a change the file already has is not reported as missing', () => {
  const done = 'const greeting = "good morning to every visitor";\nshow(greeting);';
  assert.deepEqual(applyEdit(done, { search: 'const greeting = "hello";\nshow(greeting);', replace: done }), { content: done });
});

test('lines that are simply wrong are still reported', () => {
  assert.ok('problem' in applyEdit(file, { search: 'return average;', replace: 'return median;' }));
});

test('a spread operator is not taken for a gap', () => {
  assert.deepEqual(applyEdit('const a = [\n  ...rest,\n];', { search: '  ...rest,', replace: '  ...others,' }), { content: 'const a = [\n  ...others,\n];' });
});
