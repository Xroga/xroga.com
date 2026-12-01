import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { answerBlock } from './answerBlocks';
import { CodePanel } from '../components/native-openui/upstream/components/code-panel';

const code = '# Zed Phone 9\n= Rs. 50,000\n~ Shop Alpha | Rs. 50,000 | https://www.shopalpha.pk/zed\n~ Corner Store | price not shown | javascript:alert(1)';

test('a card lists its sellers and links only secure addresses', () => {
  const block = answerBlock('cards', code);
  assert.equal(block?.kind, 'cards');
  const sellers = (block as { cards: Array<{ sellers?: unknown[] }> }).cards[0]!.sellers;
  assert.deepEqual(sellers, [{ name: 'Shop Alpha', price: 'Rs. 50,000', url: 'https://www.shopalpha.pk/zed' }, { name: 'Corner Store', price: 'price not shown', url: undefined }]);
  const html = renderToStaticMarkup(React.createElement(CodePanel, { code, language: 'cards' }));
  assert.match(html, /xv-sellers/);
  assert.doesNotMatch(html, /javascript:/);
});
