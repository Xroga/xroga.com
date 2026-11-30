import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { inline } from '@/components/native-openui/upstream/components/markdown';
import { takeAccent, withoutAnswerMarks } from './answerMarks';

(globalThis as { React?: unknown }).React = React;
const drawn = (text: string) => renderToStaticMarkup(React.createElement(React.Fragment, null, inline(text)));

test('ordinary bold has no colour; only a marked line takes one, and the mark is never shown', () => {
  assert.match(drawn('**Plain** words'), /<strong>Plain<\/strong>/);
  for (const text of ['**{blue} Book early** today', '{blue} **Book early** today']) {
    const html = drawn(text);
    assert.match(html, /<strong data-accent="blue">Book early<\/strong>/);
    assert.doesNotMatch(html, /\{blue\}/);
  }
  assert.doesNotMatch(drawn('{green} Done'), /\{green\}/);
  assert.deepEqual(takeAccent('{circle-check green} Done'), { text: '{circle-check green} Done' });
});

test('an icon mark written after words is never shown as text, and placeholders are kept', () => {
  const html = drawn('3300 {check green}');
  assert.match(html, /^3300 <span class="xv-icon" data-tone="green"/);
  assert.doesNotMatch(html, /\{check/);
  assert.match(drawn('Hello {name}, your code `{check green}` stays'), /Hello \{name\}/);
  assert.equal(withoutAnswerMarks('| 3300 {check green} |'), '| 3300 |');
});

test('the older text renderer colours the same marks', async () => {
  require.extensions['.css'] = () => {};
  const { FormattedAiMarkdown } = await import('./formatAiMarkdown');
  const html = renderToStaticMarkup(React.createElement(FormattedAiMarkdown, { content: 'A **{orange} Careful** step and **plain** one.' }));
  assert.match(html, /data-accent="orange"/);
  assert.doesNotMatch(html, /\{orange\}/);
});

test('copied and downloaded answers keep only the words', () => {
  assert.equal(withoutAnswerMarks('Then **{blue} Book early** and {red} **stop**.'), 'Then **Book early** and **stop**.');
});
