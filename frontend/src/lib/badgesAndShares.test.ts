import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { periodLead, withoutAnswerMarks } from './answerMarks';
import { calculator } from './answerBlocks';

(globalThis as { React?: unknown }).React = React;
const draw = (text: string) => renderToStaticMarkup(React.createElement(MarkdownBlocks, { text }));

test('a period before a colon is a badge in any language; names and ordinary words are not', () => {
  for (const text of ['Day 1: Old City', 'Week 2-3: Launch', 'Month 12:', '\u062f\u0646 1: \u0644\u0627\u06c1\u0648\u0631', 'Tag 4: Berlin']) assert.ok(periodLead(text), text);
  for (const text of ['iPhone 17: price', 'Top picks: here', 'Day one: x', 'Windows 11', 'The 5 best: list']) assert.equal(periodLead(text), null, text);
  assert.match(draw('**Day 1:** Old City'), /xv-badge[^>]*>Day 1</);
  assert.match(draw('## Week 2: Launch'), /xv-badge[^>]*>Week 2</);
});

test('a share chart names every colour with its percentage and shows the share in the middle', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code: 'donut | Monthly expenses\nRent: 50000\nFood: 30000\nBills: 20000', language: 'chart' }));
  assert.match(html, /<em>50%<\/em>[\s\S]*<em>30%<\/em>[\s\S]*<em>20%<\/em>/);
  assert.match(html, /xv-donut-share[^>]*>100%</);
});

test('a calculator line that cannot be calculated is shown, not dropped', () => {
  const found = calculator('a | Price | 10 | PKR\n= b | Double | a * 2 | PKR\n= c | Mystery | nothing + 1 | PKR')!;
  assert.deepEqual(found.notes, ['Mystery']);
});

test('any short value can be a badge, anywhere in the words, with a colour; code and copies are left clean', () => {
  const html = draw('- Skill: {=Beginner} and {=High risk red}\n\n| Plan | Status |\n|---|---|\n| Pro | {=Active green} |');
  assert.match(html, /xv-badge">Beginner</);
  assert.match(html, /data-tone="red">High risk</);
  assert.match(html, /data-tone="green">Active</);
  assert.doesNotMatch(html, /\{=/);
  assert.match(draw('Write `{=x}` here'), /\{=x\}/);
  assert.equal(withoutAnswerMarks('Level {=Beginner} now'), 'Level Beginner now');
});
