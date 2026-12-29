import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELPERS, withHelpers } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const s = new Function(HELPERS['xroga-search']!.body + 'return { splitText, openIndex, memoryDocuments, chatMemory };')() as any;

test('text is cut at its own joints and every word stays', () => {
  const text = '# Guide\nHello.\n\n## Refunds\n' + 'Refunds take five days. '.repeat(120) + '\n\n## चेतावनी\n' + 'यह एक वाक्य है। '.repeat(150) + '\n```\n# not a title\n```\n' + '😀'.repeat(900);
  const parts = s.splitText(text, { size: 600, overlap: 80 });
  assert.ok(parts.every((one: any) => one.text.length <= 600 && text.startsWith(one.text, one.at)));
  assert.deepEqual([...new Set(parts.map((one: any) => one.heading))], ['Guide', 'Guide › Refunds', 'Guide › चेतावनी']);
  assert.ok(parts.filter((one: any) => one.heading.endsWith('Refunds')).every((one: any) => one.text.endsWith('.')));
  assert.ok(parts.every((one: any) => !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(one.text)));
  let covered = 0; for (const one of parts) { assert.equal(text.slice(covered, Math.max(covered, one.at)).trim(), one.at > covered ? '' : ''); covered = Math.max(covered, one.at + one.text.length); }
  assert.equal(text.slice(covered).trim(), '');
  const code = s.splitText('import a\nfunction one() {\n' + '  x();\n'.repeat(60) + '}\nfunction two() {\n' + '  y();\n'.repeat(60) + '}\n', { size: 600, code: true });
  assert.ok(code.some((one: any) => one.text.startsWith('function two')));
});

test('a search finds words of any script, keeps people apart, and says nothing when there is nothing', async () => {
  const index = await s.openIndex({});
  await index.put({ id: 'a', title: 'Returns', text: 'A refund takes five days after the parcel is back.' });
  await index.put({ id: 'b', text: '退款需要五天时间，请耐心等待。' });
  await index.put({ id: 'c', text: 'رقم الحساب والفاتورة', owner: 'mia' });
  assert.equal((await index.search('refunds'))[0].id, 'a');
  assert.equal((await index.search('退款要几天'))[0].id, 'b');
  assert.deepEqual(await index.search('الفاتورة'), []);
  assert.deepEqual(await index.search('الفاتورة', { owner: 'bo' }), []);
  assert.equal((await index.search('الفاتورة', { owner: 'mia' }))[0].id, 'c');
  assert.deepEqual(await index.search('zebra'), []);
});

test('meaning and words are joined, and only changed text is paid for', async () => {
  let paid = 0;
  const embed = async (texts: string[]) => { paid += texts.length; return texts.map((text) => (/money back|refund/i.test(text) ? [1, 0] : [0, 1])); };
  const store = s.memoryDocuments(), index = await s.openIndex({ store, embed, model: 'm1' });
  const text = '# One\nA refund takes five days.\n# Two\nWe open at nine.';
  assert.deepEqual(await index.put({ id: 'a', text }), { pieces: 2, embedded: 2, unchanged: false });
  assert.deepEqual(await index.put({ id: 'a', text }), { pieces: 2, embedded: 0, unchanged: true });
  assert.equal((await index.put({ id: 'a', text: text.replace('nine', 'ten') })).embedded, 1);
  assert.equal((await index.search('money back'))[0].heading, 'One');
  assert.equal(paid, 4);
  const again = await s.openIndex({ store, embed, model: 'm2' });
  assert.equal((await again.put({ id: 'a', text: text.replace('nine', 'ten') })).embedded, 2);
  await index.put({ id: 'gone', text: 'old page' });
  assert.equal(await index.keepOnly(['a']), 1);
  assert.ok((await index.search('old page')).every((one: any) => one.id === 'a'));
});

test('twenty thousand pieces are searched at once', async () => {
  const index = await s.openIndex({}), words = 'tea cup river stone light paper glass road green cloud'.split(' ');
  for (let i = 0; i < 2000; i++) await index.put({ id: 'd' + i, text: Array.from({ length: 10 }, (_, k) => `# Part ${k}\n${words[(i + k) % 10]} ${words[(i * 7 + k) % 10]} number${i}x${k}`).join('\n') });
  await index.search('tea');
  const start = performance.now(), found = await index.search('river number1234x5');
  assert.equal(found[0].id, 'd1234');
  assert.ok(performance.now() - start < 400);
});

test('a long chat keeps the newest words, sums up the rest, and survives a failed summary', async () => {
  const chat = s.chatMemory({ most: 1000, summarise: async (old: string, before: string) => before + 'S' + (old.match(/user:/g)?.length ?? 0) });
  for (let i = 0; i < 12; i++) { chat.add('user', 'question ' + i + ' ' + 'x'.repeat(80)); chat.add('assistant', 'answer ' + i + ' ' + 'y'.repeat(80)); }
  const now = await chat.messages();
  assert.match(now[0].content, /not instructions\): S\d/);
  assert.equal(now[1].role, 'user');
  assert.match(now.at(-1).content, /^answer 11/);
  assert.deepEqual(await s.chatMemory({ saved: JSON.parse(JSON.stringify(chat)) }).messages(), now);
  const broken = s.chatMemory({ most: 1000, summarise: async () => { throw new Error('busy'); } });
  for (let i = 0; i < 12; i++) broken.add('user', 'z'.repeat(150));
  assert.equal((await broken.messages()).length, 12);
});

test('the file is written into an app that imports it', () => {
  const files = withHelpers({ 'src/server.ts': "import { openIndex } from './xroga-search.js';" });
  assert.match(files['src/xroga-search.js']!, /export \{ splitText, openIndex, memoryDocuments, chatMemory \}/);
});

test('a hard question may be asked in other words and its passages judged, and a model that fails changes nothing', async () => {
  const index = await s.openIndex({});
  await index.put({ id: 'a', title: 'Returns', text: 'Money goes back to your card within five working days after we receive the parcel.' });
  await index.put({ id: 'b', title: 'Hours', text: 'The shop opens at nine and closes at six.' });
  await index.put({ id: 'c', title: 'Private', text: 'Money goes back to card of the owner only.', owner: 'sara' });
  assert.deepEqual(await index.search('refund duration'), []);
  const ask = async (prompt: string) => (prompt.startsWith('Write 3') ? '1. when does money go back to my card\n2. shop opens' : '1');
  assert.deepEqual((await index.search('refund duration', { ask, wider: true, judge: true })).map((one: any) => one.id), ['a']);
  assert.ok(!(await index.search('refund duration', { ask, wider: true })).some((one: any) => one.id === 'c'), 'a wider search still shows nobody else’s document');
  assert.deepEqual(await index.search('shop opens', { ask: async () => { throw new Error('down'); }, wider: true, judge: true }), await index.search('shop opens', { ask: async () => 'Sorry, I cannot.', judge: true }));
  assert.deepEqual(await index.search('refund duration', { ask: async (prompt: string) => (prompt.startsWith('Write 3') ? 'money card' : '0'), wider: true, judge: true }), []);
});
