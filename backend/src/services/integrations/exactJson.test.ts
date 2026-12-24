import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExactJson, storableJson, withExactNumbers } from './exactJson.js';

test('a large id keeps every digit and ordinary values keep their type', () => {
  assert.deepEqual(parseExactJson('{"id":120210000000000123,"n":-9007199254740993,"at":1734998400123,"price":0.12345678901234567,"t":"120210000000000123","list":[90071992547409931]}'),
    { id: '120210000000000123', n: '-9007199254740993', at: 1734998400123, price: 0.12345678901234567, t: '120210000000000123', list: ['90071992547409931'] });
  assert.deepEqual(parseExactJson('{"a":1}'), { a: 1 });
  assert.throws(() => parseExactJson('{"a":1234567890123456789'));
});

test('half an emoji and a null character no longer refuse a save, and nothing else changes', () => {
  const stored = (value: unknown) => JSON.parse(storableJson(JSON.stringify(value)));
  assert.deepEqual(stored({ a: 'cut ' + '😀'.slice(0, 1), b: '😀'.slice(1) + ' end', c: 'x\0y' }), { a: 'cut \ufffd', b: '\ufffd end', c: 'xy' });
  const plain = { whole: '😀 हिंदी اردو', typed: 'the text \\ud83d and \\u0000 in code', path: 'C:\\users\\d800', quote: '"\\' };
  assert.deepEqual(stored(plain), plain);
  assert.equal(storableJson('{"a":"\\ud83d\\ude00"}'), '{"a":"\\ud83d\\ude00"}');
});

test('an exact id goes back to the app as the number its schema asks for, and as text where it asks for text', () => {
  const schema = { type: 'object', properties: { campaign: { type: 'integer' }, name: { type: 'string' }, any: { type: ['string', 'integer'] }, ids: { type: 'array', items: { type: 'integer' } }, in: { type: 'object', properties: { id: { type: 'number' } } } } };
  const sent = { campaign: '120210000000000123', name: '120210000000000123', any: '120210000000000123', ids: ['120210000000000123', 5], in: { id: '120210000000000125' }, other: '120210000000000123' };
  assert.equal(JSON.stringify(withExactNumbers(sent, schema)),
    '{"campaign":120210000000000123,"name":"120210000000000123","any":"120210000000000123","ids":[120210000000000123,5],"in":{"id":120210000000000125},"other":"120210000000000123"}');
  assert.deepEqual(withExactNumbers(sent, undefined), sent);
});
