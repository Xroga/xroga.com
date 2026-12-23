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
  videos: 'https://www.youtube.com/watch?v=abcdefghijk | A tour | Rooms',
  bars: 'Rent: 40000\nFood: 35000',
  timeline: 'Day 1: Old City | mosques\nDay 2: Bazaars | food',
};

test('a block named on its first line instead of the fence is still drawn, and ordinary text is left alone', () => {
  for (const language of [undefined, '', 'text']) {
    for (const kind of ['calculator', 'chart', 'stats', 'bars', 'cards', 'timeline']) {
      const html = renderToStaticMarkup(React.createElement(CodePanel, { code: kind + '\n' + written[kind], language }));
      assert.match(html, /xv-block|xv-flow|xv-build-answer/, kind + ' with fence ' + String(language));
      assert.doesNotMatch(html, /iui-codeblock|<pre/);
    }
  }
  for (const [code, language] of [['cards\nare fun to play', 'text'], ['stats\nimport math', 'python'], ['flow\nof water', undefined]] as const) {
    assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code, language })), /iui-codeblock/, code);
  }
});

test('a fence with no name is drawn from its notation, and unnamed code stays code', () => {
  const unnamed: Array<[string, string]> = [
    ['Checkout: customer pays @ shopify.com\nSignature gate: a mismatch returns 401 and nothing is sent\nConfirmation: message sent @ whatsapp.com', 'flow'],
    ['Start: order\nPaid: ship it || Failed: retry\nDone: close', 'flow'],
    [written.calculator!, 'calculator'], [written.chart!, 'chart'], ['Cafe One | Main Road | Good tea | \u2605 4.5 Google\nCafe Two | Mall Road | Quiet | \u2605 4.1 Google', 'places'],
  ];
  for (const [code, kind] of unnamed) assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code })), /xv-block|xv-flow/, kind);
  for (const code of ['Checkout: the customer pays in the shop\nSignature gate: a wrong signature is refused and logged\nDone: the confirmation message reaches the buyer',
    'Day 1: Old City | walk the walls\nDay 2: Bazaar | buy spices', 'Users: 10,000 | this month\nRevenue: $7,500 | up'.replace('$', ''), '# Plan A\n= $9\nSmall teams\n# Plan B\n= $19']) {
    assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code })), /xv-block|xv-flow/, code);
  }
  for (const code of ['name: app\nversion: 2', 'git status\nnpm run build', 'const a = 1;\nconst b = 2;', 'user@example.com\nadmin@example.com',
    'if (a || b) {\n  run();\n}', 'ssh: connect @ host.local first\nfor x in y; do echo; done;']) {
    assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code })), /iui-codeblock/, code);
  }
});

test('every drawn block kind has a sample', () => {
  written.connect ??= 'shopify';
  written['xroga-build'] ??= '123e4567-e89b-12d3-a456-426614174000';
  written.progress ??= 'Done: 40% | note';
  written.checklist ??= 'CNIC | original and copy';
  written.choices ??= '- Dubai | the city\n- Abu Dhabi';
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
      assert.match(html, /xv-block|xv-flow|xv-build-answer/, kind + ' was not drawn');
    }
  }
});

test('table words are never broken apart', () => {
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /table :is\(th, td\) :is\(strong, p, span, em\) \{ overflow-wrap: normal !important; word-break: normal !important;/);
});

test('no striped overlay is drawn over answers, pictures or calculators', () => {
  const styles = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.doesNotMatch(styles, /\.scanlines::after/);
});

test('a three picture gallery outranks the rules that capped picture height, so no tile is left empty', () => {
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /\.xv-block\.xv-block\.xv-block \.xv-pictures\.xv-pictures\[data-count="3"\] > a > img \{ height: 100%; min-height: 0; max-height: none; \}/);
});

test('progress bars show percentages, parts of a whole and states, in any language', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { language: 'progress', code: 'OpenAI: 95% | estimate\nلاہور: 3 of 4\n{green} Gemini: Operational' }));
  assert.match(html, /aria-valuenow="95"[\s\S]*width:95\.0%/);
  assert.match(html, /aria-valuenow="75"/);
  assert.match(html, /data-tone="green"[\s\S]*aria-valuenow="100"[\s\S]*|aria-valuenow="100"/);
  assert.doesNotMatch(html, /<pre|\{green\}/);
  const bars = renderToStaticMarkup(React.createElement(CodePanel, { language: 'bars', code: 'A: 50%\nB: 25%' }));
  assert.match(bars, /width:50\.0%[\s\S]*width:25\.0%/);
});

test('a checklist is drawn as boxes to tick, with its notes, in any language', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { language: 'checklist', code: '[ ] CNIC | original and copy\nتصاویر | دو عدد\n- [x] Form P' }));
  assert.equal(html.match(/role="checkbox"/g)?.length, 3);
  assert.match(html, /original and copy/);
  assert.match(html, /0 \/ 3/);
  assert.doesNotMatch(html, /\[ \]|\[x\]|<pre/);
});

test('a colour mark in the middle of a line becomes a badge, and code keeps its braces', async () => {
  const { repairAnswerMarkup } = await import('./repairAnswer');
  assert.equal(repairAnswerMarkup('ZDNET {green} positive, with reservations'), 'ZDNET {=positive green}, with reservations');
  for (const kept of ['{green} Ready', '**{orange} Careful** step', '1. {green} Ready', '- {green} Ready', 'const a = { green }', 'use `x {red} y`', '```js\nconst c = {red} here\n```']) {
    assert.equal(repairAnswerMarkup(kept), kept);
  }
});

test('the same drawn block is shown once, and repeated code stays', async () => {
  const { repairAnswerMarkup } = await import('./repairAnswer');
  const bar = '```chart\nbar | Price\nA: 1\nB: 2\n```', donut = '```chart\ndonut | Price share\nA: 1\nB: 2\n```';
  assert.equal(repairAnswerMarkup(`${bar}\ntext\n${donut}`), `${bar}\ntext`);
  const other = '```chart\nbar | Weight\nA: 3\nB: 4\n```';
  assert.equal(repairAnswerMarkup(`${bar}\n${other}`), `${bar}\n${other}`);
  const code = '```js\nrun();\n```';
  assert.equal(repairAnswerMarkup(`${code}\n${code}`), `${code}\n${code}`);
});

test('videos are drawn only from the video site, and unresolved lines stay readable', async () => {
  const { answerBlock, readableBlockLines } = await import('./answerBlocks');
  const found = answerBlock('videos', 'https://www.youtube.com/watch?v=abcdefghijk | A tour | Rooms\nhttps://evil.example/watch?v=abcdefghijk | Other\nhttps://www.youtube.com/results?search_query=tour | tour');
  assert.ok(found?.kind === 'videos');
  assert.deepEqual(found.items.map(item => item.id), ['abcdefghijk', undefined]);
  assert.deepEqual(readableBlockLines('find: Alpha Hotel tour | Rooms'), ['Rooms']);
});
