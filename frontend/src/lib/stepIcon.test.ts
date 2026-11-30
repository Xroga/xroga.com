import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { hasIcon } from '@/components/native-openui/upstream/components/answer-icon';
import { stepIcon } from './stepIcon';

Object.assign(globalThis, { React });
const nodeRequire = createRequire(__filename);
nodeRequire.extensions['.css'] = (module) => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) }; };
const { ProseV2 } = nodeRequire('../components/response-experience-v2/ProseV2.tsx') as typeof import('@/components/response-experience-v2/ProseV2');

test('a step with no chosen icon shows what happens, never a number', () => {
  assert.equal(stepIcon('Payment status check', 'reads the order'), 'credit-card');
  assert.equal(stepIcon('No reply or no retry', ''), 'rotate-ccw');
  assert.equal(stepIcon('Zzz', 'sends a reminder later'), 'clock');
  assert.equal(stepIcon('Zzz', 'qqq'), 'circle-dot');
  for (const name of ['rotate-ccw', 'circle-x', 'credit-card', 'message-circle', 'mail', 'shield-check', 'search-check', 'circle-check', 'truck', 'shopping-cart', 'clock', 'bell', 'zap', 'database', 'rocket', 'code', 'upload', 'download', 'search', 'file-text', 'wallet', 'user', 'pencil', 'play', 'workflow', 'circle-dot']) assert.ok(hasIcon(name), name);
  const html = renderToStaticMarkup(React.createElement(CodePanel, { language: 'flow', code: 'Payment status check: reads the order\nNo reply: send a reminder\nPaid: ship || Failed: retry' }));
  assert.doesNotMatch(html, /xv-flow-number/);
  assert.equal(html.match(/class="xv-icon"/g)?.length, 4);
});

test('a prompt reads as formatted writing in every renderer, never as a code box', () => {
  const prompt = 'Check the data first.\nThen report back.\n\n1. List cities\n2. Wait for approval';
  for (const language of ['writing', 'prompt', 'text']) {
    const html = renderToStaticMarkup(React.createElement(ProseV2, { text: '````' + language + '\n' + prompt + '\n````' }));
    assert.match(html, /xv-writing/, language);
    assert.match(html, /Copy text/, language);
    assert.match(html, /Check the data first\.[\s\S]*Then report back\./);
    assert.doesNotMatch(html, /Copy code/);
  }
  const one = renderToStaticMarkup(React.createElement(CodePanel, { language: 'text', code: 'You are working on my project. Read the repository and the connected account before changing anything at all.' }));
  assert.match(one, /xv-writing/);
  const lines = renderToStaticMarkup(React.createElement(CodePanel, { language: 'writing', code: 'Hi Ali,\nThe order is ready.\nThanks' }));
  assert.match(lines, /Hi Ali,\nThe order is ready\./);
});

test('a question written with its first outcome is drawn as the question and then both outcomes', async () => {
  const { flowSteps } = await import('./flowSteps');
  const [question, outcomes] = flowSteps('{circle-help} Fixed at first contact? Yes: confirm || No: investigate');
  assert.deepEqual(question!.parts, ['Fixed at first contact?']);
  assert.equal(question!.icon, 'circle-help');
  assert.deepEqual(outcomes!.parts, ['Yes']);
  assert.equal(outcomes!.also![0]!.parts[0], 'No');
  assert.equal(flowSteps('Paid: ship || Failed: retry').length, 1);
});

test('a plain text document with headings is formatted, and bars share one baseline', () => {
  const html = renderToStaticMarkup(React.createElement(CodePanel, { language: 'text', code: '## Rules\n- one\n\n## Report\n- two' }));
  assert.match(html, /role="heading"/);
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /ul\[data-legend="bar"\] \{ align-items: start; \}/);
});
