import { honestCardPrices } from './pageOffers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addPagePrices, readOffer } from './pageOffers.js';

const structured = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head></html>`;
const product = (name: string, offers: unknown) => ({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Product', name, offers }] });

test('a price is read from the standard product data of the exact item only', () => {
  const html = structured(product('Zed Phone 9 128GB', { '@type': 'Offer', price: '49,999', priceCurrency: 'pkr', seller: { name: 'Ali | Mobiles' } }));
  assert.deepEqual(readOffer(html, 'Zed Phone 9'), { price: 'PKR 49,999', seller: 'Ali Mobiles', soldOut: false });
  assert.equal(readOffer(html, 'Zed Phone 8'), undefined);
  assert.equal(readOffer(structured(product('Zed Phone 9', { price: '0', priceCurrency: 'PKR' })), 'Zed Phone 9'), undefined);
  assert.equal(readOffer(structured(product('Zed Phone 9', { price: 'call us', priceCurrency: 'PKR' })), 'Zed Phone 9'), undefined);
});

test('lowest of several prices, sold out and price tags are said plainly', () => {
  assert.equal(readOffer(structured(product('Alpha Lamp', { '@type': 'AggregateOffer', lowPrice: 12.5, priceCurrency: 'USD' })), 'Alpha Lamp')!.price, 'from USD 12.5');
  assert.equal(readOffer(structured(product('Alpha Lamp', { price: 12, priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock' })), 'Alpha Lamp')!.soldOut, true);
  const tags = '<meta property="og:title" content="Alpha Lamp"><meta property="product:price:amount" content="30"><meta property="product:price:currency" content="EUR">';
  assert.equal(readOffer(tags, 'Alpha Lamp')!.price, 'EUR 30');
  assert.equal(readOffer(tags.replace('content="Alpha Lamp"', 'content="Our shop"'), 'Alpha Lamp'), undefined);
});

test('sellers show the page price, a lone shop is listed, and an unreadable page changes nothing', async () => {
  const answer = ['```cards', '# Alpha Lamp', '> https://solo.example.pk/alpha-lamp | Buy | page', '~ Big Store | USD 99 | https://big.example.com/alpha-lamp',
    '~ Corner | price not shown | ', '# Beta Fan', '~ Blocked | USD 5 | https://blocked.example.com/beta', '```'].join('\n');
  const pages: Record<string, string> = {
    'https://solo.example.pk/alpha-lamp': structured(product('Alpha Lamp', { price: 700, priceCurrency: 'PKR' })),
    'https://big.example.com/alpha-lamp': structured(product('Alpha Lamp', { price: 40, priceCurrency: 'USD' })),
  };
  const priced = await addPagePrices(answer, async url => {
    if (!pages[url]) throw new Error('refused');
    return { statusCode: 200, bytes: Buffer.from(pages[url]!), contentType: 'text/html', finalUrl: url };
  });
  assert.match(priced, /~ Big Store \| USD 40 \| https:\/\/big\.example\.com\/alpha-lamp/);
  assert.match(priced, /~ solo\.example\.pk \| PKR 700 \| https:\/\/solo\.example\.pk\/alpha-lamp/);
  assert.match(priced, /~ Corner \| price not shown \|/);
  assert.match(priced, /~ Blocked \| USD 5 \| https:\/\/blocked\.example\.com\/beta/);
});

test('a page priced in another currency is not set beside the card figure', async () => {
  const answer = ['```cards', '# Alpha Lamp', '= $40', '> https://solo.example.pk/alpha-lamp | Buy | page', '~ Big Store | $41 | https://big.example.com/alpha-lamp', '```'].join('\n');
  const out = await addPagePrices(answer, async url => ({ statusCode: 200, finalUrl: url, contentType: 'text/html',
    bytes: Buffer.from(structured(product('Alpha Lamp', url.includes('solo') ? { price: 11000, priceCurrency: 'PKR' } : { price: 39, priceCurrency: 'USD' }))) }));
  assert.doesNotMatch(out, /PKR/);
  assert.match(out, /~ Big Store \| USD 39 \|/);
});

test('answers use it with the shared page reader, after links are chosen', () => {
  assert.match(readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8'), /addPagePrices\(linked\.answer, prefetch\.read, opts\.workspaceSearch\?\.signal\)/);
});

test('a headline price never undercuts every seller on its card', () => {
  const card = (head: string, ...sellers: string[]) => ['```cards', '# EarFun Air 2', head, ...sellers, '```'].join('\n');
  const dear = '~ lorvyo.com | USD 65 | https://lorvyo.com/p';
  assert.match(honestCardPrices(card('= Under $50', dear)), /^= USD 65$/m);
  for (const kept of [card('= Under $50', dear, '~ Anker | USD 49.99 | https://a.example/p'), card('= $65', dear),
    card('= Rs 9,999', '~ priceoye.pk | PKR 9,999 | https://p.example/p'), card('= Under $50', '~ shop | PKR 15,000 | https://s.example/p'), card('= Under $50')])
    assert.equal(honestCardPrices(kept), kept);
});
