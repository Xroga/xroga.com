import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';
import { defaultAttachmentPrompt } from './parseImageContent';
import { isPastedText, PASTE_AS_FILE_CHARS, PASTED_TEXT_REQUEST, pastedTextFile } from './pastedText';

test('a long paste becomes a numbered file and a short one stays in the box', async () => {
  assert.equal(pastedTextFile('short words', []), undefined);
  assert.equal(pastedTextFile(' '.repeat(PASTE_AS_FILE_CHARS), []), undefined);
  const long = 'word '.repeat(10_000);
  const first = pastedTextFile(long, [])!;
  assert.equal(first.name, 'Pasted text.md');
  assert.equal(await first.text(), long);
  assert.equal(pastedTextFile(long, [first])!.name, 'Pasted text 2.md');
  assert.ok(isPastedText(first) && !isPastedText({ name: 'notes.md' }));
  assert.equal(defaultAttachmentPrompt('', [first]), PASTED_TEXT_REQUEST);
  assert.notEqual(defaultAttachmentPrompt('', [{ name: 'notes.md', type: 'text/markdown' }]), PASTED_TEXT_REQUEST);
  assert.equal(defaultAttachmentPrompt('my own words', [first]), 'my own words');
  const bar = readFileSync(new URL('../components/terminal/TerminalChatBar.tsx', import.meta.url), 'utf8');
  assert.match(bar, /pastedTextFile\(/);
});

const draft = '## A. Campaign\n\nYou are the execution agent.\n\n- Check the budget\n- Verify the number\n\n| Metric | Purpose |\n|---|---|\n| Orders | Buying intent |\n\n```bash\nnpm test\n```';

test('a document to send is shown formatted in one card and copied as written', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code: draft, language: 'writing' }));
  assert.match(html, /xv-writing/);
  assert.match(html, /Copy text/);
  assert.match(html, /role="heading"/);
  assert.match(html, /<table/);
  assert.match(html, /<li/);
  assert.doesNotMatch(html, /## A\.|\|---\|/);
  const answer = renderToStaticMarkup(React.createElement(MarkdownBlocks, { text: 'Ready to send:\n\n````writing\n' + draft + '\n````\n\nAfter the card.' }));
  assert.match(answer, /xv-writing[\s\S]*role="heading"[\s\S]*npm[\s\S]*After the card\./);
});

test('a plain message keeps its lines, and Markdown asked for as code stays code', () => {
  const message = renderToStaticMarkup(React.createElement(CodePanel, { code: 'Hi Ali,\nThe order is ready.\nThanks', language: 'message' }));
  assert.match(message, /<pre[\s\S]*Hi Ali,\nThe order is ready\./);
  const source = renderToStaticMarkup(React.createElement(CodePanel, { code: '# Title\n\n- one', language: 'markdown' }));
  assert.match(source, /<pre/);
});

test('a short title in a text fence is a writing card, while commands and code stay code', () => {
  const title = renderToStaticMarkup(React.createElement(CodePanel, { code: '11 ft x 1 ft Wooden Planks, 1 inch Thick, 11 Pieces - 3500 PKR Each', language: 'text' }));
  assert.match(title, /xv-writing/);
  assert.doesNotMatch(title, /Plain text/);
  const short = renderToStaticMarkup(React.createElement(CodePanel, { code: 'Wooden planks for sale', language: 'writing' }));
  assert.match(short, /xv-writing/);
  for (const code of ['npm run build', '$ git status', 'const total = 3500 * 11;', '/usr/local/bin']) {
    const html = renderToStaticMarkup(React.createElement(CodePanel, { code, language: 'text' }));
    assert.doesNotMatch(html, /xv-writing/, code);
  }
});

test('an unnamed fence of ordinary sentences is a writing card, and unnamed code stays code', () => {
  const ad = renderToStaticMarkup(React.createElement(CodePanel, { code: 'For sale: 11 wooden planks.\nPrice: PKR 3,500 per plank [fixed / negotiable].', language: undefined }));
  assert.match(ad, /xv-writing/);
  for (const code of ['npm run build', 'const total = 3500 * 11;', 'ls | grep foo bar baz']) {
    const html = renderToStaticMarkup(React.createElement(CodePanel, { code, language: undefined }));
    assert.doesNotMatch(html, /xv-writing/, code);
  }
});

test('the dark skin is plain black behind the whole workspace and the composer', () => {
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const skin = css.slice(css.indexOf('.terminal-skin-dark {'), css.indexOf('}', css.indexOf('.terminal-skin-dark {')));
  for (const token of ['--terminal-ui-surface', '--terminal-ui-raised', '--term-chrome']) assert.match(skin, new RegExp(token + ': #000000;'));
  assert.match(skin, /background: #000000;/);
});
