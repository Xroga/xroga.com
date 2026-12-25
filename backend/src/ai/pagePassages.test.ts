import assert from 'node:assert/strict';
import test from 'node:test';
import { passages, relevantPassages } from './pagePassages.js';
import { readPageNotes } from './pageText.js';

const filler = Array.from({ length: 4000 }, (_, i) => `Line ${i} talks about ordinary weather and nothing else at all.`);
const long = ['The Annual Report', ...filler.slice(0, 3000), 'The zebra bridge opened in March and cost nine million.', ...filler.slice(3000)].join('\n');

test('a very long page is read whole and its relevant part is chosen in milliseconds', () => {
  const started = Date.now();
  const chosen = relevantPassages(long, 'when did the zebra bridge open', 3000);
  assert.ok(Date.now() - started < 1500);
  assert.match(chosen, /^The Annual Report/);
  assert.match(chosen, /zebra bridge opened in March/);
  assert.ok(chosen.length <= 3000 + 200);
});

test('short pages and unmatched questions read from the start; one endless line is still cut', () => {
  assert.equal(relevantPassages('short', 'x', 100), 'short');
  assert.match(relevantPassages(long, 'qqqq', 2000), /Line 0 /);
  assert.ok(passages('word '.repeat(2000)).every(part => part.length <= 1400));
});

test('the answer does not wait for a slow result once enough pages arrived', async () => {
  const body = '<article><p>' + 'The river rose four metres. '.repeat(20) + '</p></article>';
  const started = Date.now();
  const notes = await readPageNotes('river', ['https://a.example.com/1', 'https://b.example.com/2', 'https://c.example.com/3', 'https://slow.example.com/4'], async url => {
    if (url.includes('slow')) await new Promise(resolve => setTimeout(resolve, 3500));
    return { statusCode: 200, bytes: Buffer.from(body), contentType: 'text/html', finalUrl: url };
  });
  assert.ok(Date.now() - started < 2000);
  assert.doesNotMatch(notes, /slow\.example/);
  assert.match(notes, /c\.example\.com/);
});
