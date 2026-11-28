import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withoutLongDashes } from './longDashes';
import { serializeAssistantCopy } from './assistantCopy';

test('long dashes leave sentences, tables and ranges readable', () => {
  for (const [input, expected] of [
    ['Cats purr \u2014 not only when happy.', 'Cats purr, not only when happy.'],
    ['one\u2014two', 'one, two'],
    ['Pages 10\u201420', 'Pages 10-20'],
    ['Note: \u2014 keep it', 'Note: keep it'],
    ['| Fee | \u2014 |', '| Fee | - |'],
    ['\u2014 Author', 'Author'],
    ['It works \u2014.', 'It works.'],
    ['A dash \u2014\nthen a line', 'A dash\nthen a line'],
    ['A 15\u201320% tip', 'A 15\u201320% tip'],
  ]) assert.equal(withoutLongDashes(input), expected, JSON.stringify(input));
});

test('code keeps every character, and shown and copied answers are both cleaned', () => {
  const code = 'Run `a \u2014 b` then\n```py\nx = "\u2014"\n```\nDone \u2014 really.';
  assert.equal(withoutLongDashes(code), 'Run `a \u2014 b` then\n```py\nx = "\u2014"\n```\nDone, really.');
  assert.match(serializeAssistantCopy('Safe \u2014 and fast.'), /^Safe, and fast\./);
});
