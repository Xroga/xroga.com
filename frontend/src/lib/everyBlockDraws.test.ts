import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { DRAWN_BLOCKS } from './answerBlocks';

(globalThis as { React?: unknown }).React = React;

// A permanent guard: every drawn block, written well or badly, is shown to the reader as a drawing or as plain words,
// never as code. A change that breaks any of them fails here before it can be released.
const written: Record<string, string> = {
  calculator: 'users | Total users | 10,000 | users\nprice | Price per user | $25 | USD per month\n= revenue | Monthly revenue | users * price | USD',
  chart: 'line | Monthly sales\nJan: 120\nFeb: 135\nMar: 128',
  flow: 'Shop: order placed @ shopify.com\n{circle-check green} Paid: saved @ supabase.com || {triangle-alert red} Failed: retry',
  cards: '# Plan A | starter\n= $5\nSmall teams\n# Plan B\n= $9',
  places: 'Galata Tower | Beyoglu, Istanbul | City view | ★ 4.5 Google',
  pictures: 'https://upload.wikimedia.org/a.jpg | A view | https://en.wikipedia.org/wiki/A',
  stats: 'Users: 10,000 | this month\nRevenue: $7,500',
  bars: 'Rent: 40000\nFood: 35000',
  timeline: 'Day 1: Old City | mosques\nDay 2: Bazaars | food',
};

test('a block named on its first line instead of the fence is still drawn, and ordinary text is left alone', () => {
  for (const language of [undefined, '', 'text']) {
    for (const kind of ['calculator', 'chart', 'stats', 'bars', 'cards', 'timeline']) {
      const html = renderToStaticMarkup(React.createElement(CodePanel, { code: kind + '\n' + written[kind], language }));
      assert.match(html, /xv-block|xv-flow/, kind + ' with fence ' + String(language));
      assert.doesNotMatch(html, /iui-codeblock|<pre/);
    }
  }
  for (const [code, language] of [['cards\nare fun to play', 'text'], ['stats\nimport math', 'python'], ['flow\nof water', undefined]] as const) {
    assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code, language })), /iui-codeblock/, code);
  }
});

test('every drawn block kind has a sample', () => {
  assert.deepEqual([...DRAWN_BLOCKS].sort(), Object.keys(written).sort());
});

test('no drawn block is ever shown as code, even when it is written badly or unfinished', () => {
  for (const [kind, code] of Object.entries(written)) {
    for (const body of [code, code.slice(0, Math.ceil(code.length / 3)), 'nonsense that fits nothing', '']) {
      const html = renderToStaticMarkup(React.createElement(CodePanel, { code: body, language: kind }));
      assert.doesNotMatch(html, /iui-codeblock|<pre/, kind + ' shown as code: ' + body.slice(0, 40));
    }
    // Written well, it is drawn, not merely listed as words. Pictures need the server's offered list, so they are left out.
    if (kind !== 'pictures') {
      const html = renderToStaticMarkup(React.createElement(CodePanel, { code, language: kind }));
      assert.match(html, /xv-block|xv-flow/, kind + ' was not drawn');
    }
  }
});

test('table words are never broken apart', () => {
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /table :is\(th, td\) :is\(strong, p, span, em\) \{ overflow-wrap: normal !important; word-break: normal !important;/);
});
