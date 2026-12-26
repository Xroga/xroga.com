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

test('written addresses are dropped, unfound sellers get a search for the item at that store', () => {
  const written = '```cards\n# Zed Phone 9\n~ Shop Alpha | Rs. 50,000 | https://evil.example/x\n~ Corner Store | price not shown\n> Buy\n```';
  const { answer, urls } = addItemLinks(written, pages);
  assert.match(answer, /~ Shop Alpha \| Rs\. 50,000 \| https:\/\/www\.shopalpha\.pk\/zed-phone-9/);
  assert.match(answer, /~ Corner Store \| price not shown \| https:\/\/www\.google\.com\/search\?q=Zed%20Phone%209%20Corner%20Store/);
  assert.doesNotMatch(answer, /evil\.example/);
  assert.ok(urls.includes('https://www.shopalpha.pk/zed-phone-9'));
});

test('a card Buy button goes to the seller that card names', async () => {
  const { answer } = addItemLinks('```cards\n# Zed Phone 9 | cheapest\n~ BetaMart | Rs. 49,000\n> Buy\n# Zed Phone 9 | nearby\n~ Corner Store | price not shown\n> Buy\n```', pages);
  assert.match(answer, /> https:\/\/betamart\.com\.pk\/p\/zed-phone-9 \| Buy \| page/);
  assert.match(answer, /> https:\/\/www\.google\.com\/search\?q=Zed%20Phone%209%20Corner%20Store \| Buy \| search/);
  const { buyingRule, nativeWrittenPrompt } = await import('./nativeOpenUiPrompt.js');
  assert.match(buyingRule, /so nothing is said twice/);
  assert.ok(nativeWrittenPrompt(true).includes(buyingRule));
});

test('a trip or booking question that only asks the cost still gets the buying shape, and offers are never put in a table', async () => {
  const { buyingRule } = await import('./nativeOpenUiPrompt.js');
  assert.match(buyingRule, /A trip, a holiday, a flight, a stay[^:]*is never that, even when the question is only what it costs/);
  assert.match(buyingRule, /never put in a table/);
  assert.doesNotMatch(buyingRule, /even when they mention buying: no pictures, sellers or cards/);
});

test('a Normal Chat answer waits for a slow start instead of failing at a first-word deadline or paying for a second attempt', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /firstTokenMs:\s*30_000/);
  assert.match(source, /budget:\s*\{\s*firstTokenMs:\s*NORMAL_CHAT_SILENCE_MS\s*\}/);
  assert.doesNotMatch(source, /BUILDER_FIRST_TOKEN_TIMEOUT'\)\s*throw error;\s*return read\(\)/);
});

test('a trip gets flight and hotel cards with Book buttons, shown by example', async () => {
  const { buyingRule } = await import('./nativeOpenUiPrompt.js');
  assert.match(buyingRule, /two headed parts, each one cards block, never a table/);
  assert.match(buyingRule, /"> Book"/);
});

test('a card with no found page searches with its own button words, not always for a purchase', async () => {
  const { chooseLink } = await import('./itemLinks.js');
  assert.match(chooseLink('Computer Use Mini', [], true, 'View repo')!.url, /q=Computer%20Use%20Mini%20View%20repo$/);
  assert.match(chooseLink('Sony WH-1000XM5', [], true, 'Buy')!.url, /q=Sony%20WH-1000XM5%20Buy$/);
  assert.match(chooseLink('Sony WH-1000XM5', [], true)!.url, /q=Sony%20WH-1000XM5%20buy$/);
});
