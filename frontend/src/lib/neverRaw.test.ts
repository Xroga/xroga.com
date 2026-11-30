import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownBlocks, inline } from '@/components/native-openui/upstream/components/markdown';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { calculator, calculatorValues } from './answerBlocks';
import { repairAnswerMarkup } from './repairAnswer';
import { flowSteps } from './flowSteps';

(globalThis as { React?: unknown }).React = React;
const rows = 'price | Selling price | 3,000 PKR | PKR\ncost | Cost per suit | 1800 | PKR\norders | Orders a month | 40 orders | orders';
const results = '= yearly | Yearly profit | Net × 12 | PKR\n= net | Monthly profit | (price − cost) × orders | PKR\n= tax | Tax | net * 10% | PKR';

test('a calculator works however its numbers and formulas are written, in any order', () => {
  const found = calculator(rows + '\n' + results)!;
  assert.deepEqual(found.inputs.map(item => item.value), [3000, 1800, 40]);
  const values = calculatorValues(found.inputs, found.results, {})!;
  assert.deepEqual([values.net, values.yearly, values.tax], [48000, 576000, 4800]);
  assert.equal(calculator('a | A | 7 | x\n= b | B | a % 4 | x')!.results.length, 1);
});

test('calculator and chart lines written without a fence, or with another label, are still drawn', () => {
  for (const text of ['Here it is.\n\ncalculator\n' + rows + '\n' + results + '\n\nDone.', rows + '\n= net | Profit | price - cost | PKR',
    'chart\nline | Sales\nJan: 120\nFeb: 135\nMar: 128']) {
    assert.match(repairAnswerMarkup(text), /```(?:calculator|chart)\n[\s\S]+\n```/, text.slice(0, 30));
  }
  for (const language of ['calc', 'Calculator:', 'profit-calculator', 'calculator PKR']) {
    const html = renderToStaticMarkup(React.createElement(CodePanel, { code: rows + '\n= net | Profit | price - cost | PKR', language }));
    assert.match(html, /xv-block/, language);
  }
});

test('table rows without a divider become a table, tags are dropped, and real code is never touched', () => {
  assert.equal(repairAnswerMarkup('| A | B |\n| 1 | 2 |'), '| A | B |\n| --- | --- |\n| 1 | 2 |');
  assert.equal(repairAnswerMarkup('One<br>two <b>bold</b> <span>kept</span>'), 'One two **bold** kept');
  for (const same of ['| A | B |\n|---|---|\n| 1 | 2 |', '```html\n<b>x</b><br>\n```', '```text\n| a |\n| b |\n```', 'Use `<br>` here | there',
    'Stats\nare | useful', 'calculator\nis a word']) assert.equal(repairAnswerMarkup(same), same, same);
});

test('an unknown icon mark is shown as a plain icon, never as text, and consecutive named items are marked as points', () => {
  const drawn = (text: string) => renderToStaticMarkup(React.createElement(React.Fragment, null, inline(text)));
  for (const text of ['{tick-mark green} Done', 'Price 3300 {tick green}', '{not-an-icon} Title']) assert.doesNotMatch(drawn(text), /\{/, text);
  assert.match(drawn('Hello {name}'), /\{name\}/);
  const html = renderToStaticMarkup(React.createElement(MarkdownBlocks, { text: '**Lahore Zoo** wins on value.\n\n**Joyland** has rides.' }));
  assert.equal(html.match(/xv-lead/g)?.length, 2);
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /\.xv-lead::before/);
  assert.match(styles, /li::marker \{ color: #3d9bff/);
});

test('a mark written inside a drawn block is never shown, and still gives its icon', () => {
  const [first] = flowSteps('Outcome: {circle-check green} Captured, order confirmed || Declined: {=High risk red} no paid event');
  assert.equal(first!.detail, 'Captured, order confirmed');
  assert.equal(first!.icon, 'circle-check');
  assert.equal(first!.also![0]!.detail, 'High risk no paid event');
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code: 'Day 1: Start {sun orange} early | bring {green} water and {=Free} maps', language: 'timeline' }));
  assert.doesNotMatch(html, /\{(?:sun|green|=)/);
  assert.match(renderToStaticMarkup(React.createElement(CodePanel, { code: 'Hello: say {name} here\nBye: done', language: 'timeline' })), /\{name\}/);
});
