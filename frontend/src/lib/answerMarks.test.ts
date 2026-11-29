import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeMark, withoutAnswerMarks } from './answerMarks';

test('a mark names an icon and an optional tone', () => {
  assert.deepEqual(takeMark('{rocket green} Launch'), { text: 'Launch', icon: 'rocket', tone: 'green' });
  assert.deepEqual(takeMark('{inbox} لیڈ'), { text: 'لیڈ', icon: 'inbox' });
  for (const plain of ['{ "a": 1 }', '{name} ', 'Use {name} here', '(optional) Title', '{{value}} x']) assert.deepEqual(takeMark(plain), { text: plain });
});

test('marks in table cells, list items and bold leads are not copied', () => {
  assert.equal(withoutAnswerMarks('| {wifi} Wi-Fi | **{zap green} Fast** |\n- **{check} Done**: yes\n- keep **{name}** here'),
    '| Wi-Fi | **Fast** |\n- **Done**: yes\n- keep **{name}** here');
});

test('copied answers keep the words only and leave code placeholders alone', () => {
  assert.equal(withoutAnswerMarks('## {rocket green} Launch\n- {check} Done\n{inbox} Lead: x || {bell red} Alert\nHello {name}, your {code}.'),
    '## Launch\n- Done\nLead: x || Alert\nHello {name}, your {code}.');
  const code = '```python\n{total} items\n```\n```flow\n{inbox} Lead\n```';
  assert.equal(withoutAnswerMarks(code), '```python\n{total} items\n```\n```flow\nLead\n```');
});
