import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spokenLanguage, spokenPieces, spokenText } from './readAloud';

test('marks, code, links and numbers of sources are not read out', () => {
  assert.equal(spokenText('## Prices\n**Tea** costs 3.50 [1]. See [the shop](https://x.example/a).\n```js\nrun()\n```\n- *One* 🎉\n| A | B |\n|---|---|\n| 1 | 2 |'), 'Prices\nTea costs 3.50. See the shop.\nOne\nA, B.\n1, 2.');
});

test('long text is cut at sentences and clauses without losing or breaking anything', () => {
  const text = `It costs 3.50 today. ${'A long clause that goes on, '.repeat(12)}and ends here. यह पहला वाक्य है। दूसरा वाक्य। ${'字'.repeat(400)}`;
  const pieces = spokenPieces(text);
  assert.equal(pieces[0], 'It costs 3.50 today.');
  assert.ok(pieces.every(piece => piece.length <= 184), String(Math.max(...pieces.map(piece => piece.length))));
  assert.equal(pieces.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
  assert.ok(pieces.includes('यह पहला वाक्य है।'));
  assert.ok(spokenPieces('क्षि'.repeat(100)).every(piece => !/^\p{M}/u.test(piece)));
  assert.deepEqual(spokenPieces('— …\n'), []);
});

test('the voice follows the writing most of the text is in', () => {
  const said: Record<string, string> = { 'The price is ten dollars and it is good.': 'en', 'El precio está en la página para los clientes.': 'es', 'यह Next.js में बना है': 'hi', 'یہ ایک اچھا کام ہے': 'ur', 'هذا هو السعر': 'ar', '価格はこちらです': 'ja', '价格在这里': 'zh', 'Это цена': 'ru', 'Der Preis ist nicht für die Kunden.': 'de' };
  for (const [text, language] of Object.entries(said)) assert.equal(spokenLanguage(text), language, text);
});
