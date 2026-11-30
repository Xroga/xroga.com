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
    ['A 15\u201320% tip', 'A 15-20% tip'],
    ['Rs 100 \u2013 500', 'Rs 100-500'],
    ['Fast \u2013 and cheap', 'Fast, and cheap'],
    ['Lahore\u2013Islamabad road', 'Lahore-Islamabad road'],
    ['- **{blue} Reuse the ad** \u2014 keep it', '- **{blue} Reuse the ad**: keep it'],
    ['**Price** \u2013 Rs 500', '**Price**: Rs 500'],
  ]) assert.equal(withoutLongDashes(input), expected, JSON.stringify(input));
});

test('drawn blocks and copy-ready text lose dashes too, real code keeps them', () => {
  assert.equal(withoutLongDashes('```stats\nPrice: Rs 100\u2013500\n```'), '```stats\nPrice: Rs 100-500\n```');
  assert.equal(withoutLongDashes('```text\nHi \u2013 thanks\n```'), '```text\nHi, thanks\n```');
  assert.equal(withoutLongDashes('```js\nx = "\u2013"\n```'), '```js\nx = "\u2013"\n```');
});

test('code keeps every character, and shown and copied answers are both cleaned', () => {
  const code = 'Run `a \u2014 b` then\n```py\nx = "\u2014"\n```\nDone \u2014 really.';
  assert.equal(withoutLongDashes(code), 'Run `a \u2014 b` then\n```py\nx = "\u2014"\n```\nDone, really.');
  assert.match(serializeAssistantCopy('Safe \u2014 and fast.'), /^Safe, and fast\./);
});
