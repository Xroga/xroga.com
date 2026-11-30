import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CodePanel } from '@/components/native-openui/upstream/components/code-panel';
import { answerBlock } from './answerBlocks';
import { offeredOnly, rememberPictures } from './offeredPictures';
import { sourcesAbout } from './answerSources';

Object.assign(globalThis, { React });
const code = '# Redmi 13 | camera\n> https://shop.example.com/redmi-13 | Buy now | page\n= Rs 34,000\n- 108MP';

test('an offered link makes the name clickable with a button that says where it goes', () => {
  rememberPictures(['https://shop.example.com/redmi-13']);
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code, language: 'cards' }));
  assert.match(html, /<a href="https:\/\/shop\.example\.com\/redmi-13" target="_blank" rel="noopener noreferrer"><?[^]*Redmi 13/);
  assert.match(html, /Buy now/);
  assert.match(html, /shop\.example\.com<\/small>/);
  assert.match(html, /Details about Redmi 13/);
  assert.doesNotMatch(html, /&gt; https/);
});

test('a link the server did not offer is never followed, and a line without an address is not shown', () => {
  const block = offeredOnly(answerBlock('cards', '# Thing\n> https://evil.example.com/x | Buy now | official\n= 1'));
  assert.equal(block?.kind === 'cards' && block.cards[0]!.action, undefined);
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code: '# Thing\n> Buy now\n= 1', language: 'cards' }));
  assert.doesNotMatch(html, /Buy now|<a /);
});

test('details show only the searched pages that name the item, and the follow-up uses the existing box', () => {
  const sources = [{ title: 'Redmi 13 review', url: 'https://a.example.com', snippet: 'good' }, { title: 'Poco C85', url: 'https://b.example.com' }];
  assert.deepEqual(sourcesAbout('Xiaomi Redmi 13', sources).map(source => source.url), ['https://a.example.com']);
  const panel = readFileSync(new URL('../components/native-openui/upstream/components/item-cards.tsx', import.meta.url), 'utf8');
  assert.match(panel, /xroga:companion-ask/);
  assert.match(panel, /What people are saying/);
  const bar = readFileSync(new URL('../components/terminal/TerminalChatBar.tsx', import.meta.url), 'utf8');
  assert.match(bar, /'xroga:companion-ask'/);
});

test('excerpts read as plain words and picture captions show no site label', async () => {
  const { plainExcerpt } = await import('./answerSources');
  assert.equal(plainExcerpt('# Prices **now** [shop](https://a.example.com) | list'), 'Prices now shop list');
  const styles = readFileSync(new URL('../styles/answerExperience.css', import.meta.url), 'utf8');
  assert.match(styles, /\.xv-pictures\.xv-pictures a span small \{ display: none !important; \}/);
});
