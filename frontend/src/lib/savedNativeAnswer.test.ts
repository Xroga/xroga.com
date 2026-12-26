import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownBlocks } from '../components/native-openui/upstream/components/markdown';
import { usesWorkspaceMarks, withoutOrphanCitations } from './savedNativeAnswer';

Object.assign(globalThis, { React });

const saved = '{icon-shopping-cart} **Best pick.** Prices vary [13].\n\n## {tag} Sellers\n\n| Model | Price |\n|---|---|\n| Alpha | $38 [3] |';

test('a saved answer with Workspace marks never shows the marks or orphan source numbers', () => {
  assert.equal(usesWorkspaceMarks(saved), true);
  const html = renderToStaticMarkup(React.createElement(MarkdownBlocks, { text: withoutOrphanCitations(saved) }));
  assert.doesNotMatch(html, /\{icon-|\{tag\}|\[13\]|\[3\]/);
  assert.match(html, /Best pick/);
  assert.match(html, /<table/);
  const wired = readFileSync(new URL('./formatAiMarkdown.tsx', import.meta.url), 'utf8');
  assert.match(wired, /usesWorkspaceMarks\(props\.content\)/);
  assert.match(wired, /<MarkdownBlocks text=\{text\} renderCitation=/);
});

test('a saved answer with sources shows source chips, not bare numbers', () => {
  const wired = readFileSync(new URL('./formatAiMarkdown.tsx', import.meta.url), 'utf8');
  assert.match(wired, /'source-' \+ \(index \+ 1\)/);
  assert.match(wired, /renderCitation=\{\(number, href, cluster\) => evidenceCitation\(evidence, number, href, cluster\)\}/);
});

test('ordinary text and code are left to the usual renderer', () => {
  assert.equal(usesWorkspaceMarks('A plain answer with {braces} in a sentence.'), false);
  assert.equal(usesWorkspaceMarks('```css\n{color}\n```'), false);
  assert.equal(usesWorkspaceMarks('```cards\n# A\n```'), true);
  assert.equal(withoutOrphanCitations('Rows [2].\n```js\nconst a = list [1];\n```'), 'Rows.\n```js\nconst a = list [1];\n```');
});

test('a running build raises no popups; its progress is shown in the conversation', () => {
  assert.doesNotMatch(readFileSync(new URL('../context/TerminalChatContext.tsx', import.meta.url), 'utf8'), /still building/i);
});

test('every way an answer writes an icon reaches the renderer that draws it', async () => {
  const { NOTHING_CHANGED } = await import('./computer/proof');
  for (const text of [NOTHING_CHANGED, `Done.\n\n${NOTHING_CHANGED}`, '## {map} Plan\nGo.', '| {wifi} Wi-Fi | Fast |', '- {circle-check green} Saved', 'Outcome: {triangle-alert red} failed', '**{blue} Book early**']) {
    assert.equal(usesWorkspaceMarks(text), true, text);
  }
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(MarkdownBlocks, { text: NOTHING_CHANGED })), /\{shield\}/);
  const gate = readFileSync(new URL('../components/terminal/SwarmMessageLog.tsx', import.meta.url), 'utf8');
  assert.match(gate, /workspace=\{Boolean\(msg\.executionActivity/);
});

test('an answer that holds a card to connect or approve keeps the view that draws the card', async () => {
  const { holdsAppCard } = await import('./connectedAppResult');
  assert.equal(holdsAppCard('{mail} Ready.\n\n[Review](/dashboard/actions/confirm/11111111-1111-4111-8111-111111111111)'), true);
  assert.equal(holdsAppCard('[Connect](/xroga/tool-ui?type=connection_required)'), true);
  assert.equal(holdsAppCard('{mail} Ready. [Site](https://example.com/a)'), false);
});
