import assert from 'node:assert/strict';
import test from 'node:test';
import { addItemLinks, sellerPage } from './itemLinks.js';

const pages = [
  { url: 'https://www.shopalpha.pk/zed-phone-9', title: 'Zed Phone 9' },
  { url: 'https://betamart.com.pk/p/zed-phone-9', title: 'Zed Phone 9 price' },
  { url: 'https://www.shopalpha.pk/zed-phone-8', title: 'Zed Phone 8' },
];

test('each seller is linked only to its own page of that exact item', () => {
  assert.equal(sellerPage('Zed Phone 9', 'Shop Alpha', pages), 'https://www.shopalpha.pk/zed-phone-9');
  assert.equal(sellerPage('Zed Phone 9', 'BetaMart', pages), 'https://betamart.com.pk/p/zed-phone-9');
  assert.equal(sellerPage('Zed Phone 9', 'Unknown Store', pages), undefined);
  assert.equal(sellerPage('Zed Phone 7', 'Shop Alpha', pages), undefined);
});

test('written addresses are dropped, unfound sellers keep their price without a link', () => {
  const written = '```cards\n# Zed Phone 9\n~ Shop Alpha | Rs. 50,000 | https://evil.example/x\n~ Corner Store | price not shown\n> Buy\n```';
  const { answer, urls } = addItemLinks(written, pages);
  assert.match(answer, /~ Shop Alpha \| Rs\. 50,000 \| https:\/\/www\.shopalpha\.pk\/zed-phone-9/);
  assert.match(answer, /~ Corner Store \| price not shown \| (\n|$)/);
  assert.doesNotMatch(answer, /evil\.example/);
  assert.ok(urls.includes('https://www.shopalpha.pk/zed-phone-9'));
});
