import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closest, rankIndex, stem, wordsIn } from './textRank.js';

const one = (name: string, body: string) => [{ text: name, weight: 3 }, { text: body, weight: 1 }];

test('names are read by their parts and words by their other forms', () => {
  assert.deepEqual(wordsIn('addToCart'), ['addtocart', 'add', 'to', 'cart']);
  assert.equal(stem('payments'), stem('payment'));
  assert.equal(stem('creating'), stem('created'));
  assert.equal(stem('css'), 'css');
});

test('a word in the name beats the same word in passing, and more of the question beats one word repeated', () => {
  const search = rankIndex([one('notes.ts', 'invoice '.repeat(30)), one('invoice.ts', 'makes a total'), one('mail.ts', 'send the invoice by email')]);
  assert.equal(search('invoice')[0]!.at, 1);
  assert.equal(search('send invoice email')[0]!.at, 2);
});

test('part of a name, a misspelling and a language without spaces are still found; nonsense is not', () => {
  const search = rankIndex([one('a.ts', 'function checkoutTotal() {}'), one('b.ts', '购物车页面 支付')]);
  assert.equal(search('chekout')[0]!.at, 0);
  assert.equal(search('购物车')[0]!.at, 1);
  assert.deepEqual(search('zzzzqqq'), []);
});

test('the closest name is offered for one that does not exist', () => {
  assert.deepEqual(closest('src/compnents/Header.tsx', ['src/components/Header.tsx', 'api/index.ts'], 1), ['src/components/Header.tsx']);
});
