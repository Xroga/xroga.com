import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemPrefetch } from './itemPrefetch.js';
import { observePartial, partialReporter, withPartialSink } from './progressChannel.js';

const reply = async (url: string) => ({ bytes: Buffer.from('{}'), contentType: 'application/json', finalUrl: url, statusCode: 200 });

test('a finished name is warmed once and a finished block starts one search for its buttons', async () => {
  const read: string[] = [], asked: string[][] = [];
  const ahead = itemPrefetch({ known: () => [], read: async url => { read.push(url); return reply(url); },
    search: async names => { asked.push(names); return ['https://shop.example.com/a']; } });
  ahead.follow('```cards\n# Redmi 13 | cam');
  assert.equal(read.length, 0);
  ahead.follow('```cards\n# Redmi 13 | camera\n> Buy\n');
  ahead.follow('```cards\n# Redmi 13 | camera\n> Buy\n- x\n```\n');
  ahead.follow('```cards\n# Redmi 13 | camera\n> Buy\n- x\n```\nmore');
  assert.equal(read.filter(url => url.includes('en.wikipedia.org')).length, 1);
  assert.deepEqual(asked, [['buy Redmi 13']]);
  assert.deepEqual(await ahead.pages(), ['https://shop.example.com/a']);
  assert.ok(ahead.searched.has('Redmi 13'));
});

test('ordinary writing and private numbers start nothing, and a failure is retried later', async () => {
  let calls = 0;
  const ahead = itemPrefetch({ known: () => [], read: async url => { calls++; if (calls === 1) throw new Error('down'); return reply(url); }, search: async () => { throw new Error('x'); } });
  ahead.follow('# A heading in prose\nwords\n');
  ahead.follow('```cards\n# Card 4111 1111 1111 1111\n> Pay\n```\n');
  assert.equal(calls, 0);
  await assert.rejects(ahead.read('https://a.example.com/x'));
  await ahead.read('https://a.example.com/x');
  assert.equal(calls, 2);
  assert.deepEqual(await ahead.pages(), []);
});

test('watching the answer never changes what the reader is shown', () => {
  const shown: string[] = [], seen: string[] = [];
  withPartialSink(text => shown.push(text), () => observePartial(text => { seen.push(text); throw new Error('look-ahead'); }, () => partialReporter()!('hi')));
  assert.deepEqual(shown, ['hi']);
  assert.deepEqual(seen, ['hi']);
});
