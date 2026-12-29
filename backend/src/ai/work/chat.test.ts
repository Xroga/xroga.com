import assert from 'node:assert/strict';
import test from 'node:test';
import { answerFromData, openData } from '../dataFiles.js';
import { withPartialSink, cutPartial, partialReporter } from '../progressChannel.js';
import { beforeBlocks, readWork, runWork } from './run.js';
import { WORK_RULE, WORK_TOOLS } from './tools.js';

const page = (html: string, contentType = 'text/html') => ({ bytes: Buffer.from(html), contentType, finalUrl: 'https://shop.example/', statusCode: 200 });
const nowhere = async () => { throw new Error('no network'); };
const block = (job: object) => '```work\n' + JSON.stringify(job) + '\n```';

test('a reply that asks for work gets the exact result back, and the next reply is the answer', async () => {
  const seen: string[] = [];
  const reply = await answerFromData(undefined, async (turns) => { seen.push(turns.at(-1)?.content ?? ''); return { text: turns.length ? 'You pay 622.12 a month.' : block({ tool: 'loan', title: 'ماہانہ قسط', amount: 20000, yearlyRate: 7.5, months: 36, start: '2027-01-01' }) }; }, undefined, undefined, { person: '', read: nowhere });
  assert.equal(reply.text, 'You pay 622.12 a month.');
  assert.match(seen[1]!, /ماہانہ قسط[\s\S]*"payment":622\.12/);
});

test('an ordinary answer costs one call', async () => {
  let calls = 0;
  await answerFromData(undefined, async () => { calls += 1; return { text: 'Paris.\n```js\nwork()\n```' }; }, undefined, undefined, { person: '', read: nowhere });
  assert.equal(calls, 1);
});

test('without permission to work, a block is only text', async () => {
  const text = block({ tool: 'loan' });
  assert.equal((await answerFromData(undefined, async () => ({ text }))).text, text);
});

test('a wrong job, wrong JSON and missing facts each come back with what to send, and good ones still run', async () => {
  const out = await runWork(readWork([block({ tool: 'loann' }), '```work\n{oops\n```', block({ tool: 'invoice', currency: 'USD' }), block({ tool: 'constructor' }), block({ tool: 'work_days', from: '2027-03-01', to: '2027-03-31' })].join('\n')), { person: '', read: nowhere });
  assert.match(out, /There is no job “loann”/); assert.match(out, /not valid JSON/); assert.match(out, /“lines” must be a list\. It takes lines:/); assert.match(out, /There is no job “constructor”/); assert.match(out, /"workDays":23/);
});

test('rows come from an attached table, all of them and not only the first 200', async () => {
  const session = (await openData([{ name: 'orders.csv', kind: 'csv', bytes: Buffer.from(`id,amount\n${Array.from({ length: 950 }, (_, i) => `${i === 900 ? 5 : i},${i === 700 ? '' : i}`).join('\n')}`) }]))!;
  try {
    const out = await runWork(readWork(block({ tool: 'check_table', rows: { sql: `SELECT * FROM ${session.tables[0]!.name} ORDER BY rowid;` }, checks: [{ is: 'unique', column: 'id' }, { is: 'filled', column: 'amount' }, { is: 'rows', value: 950 }] })), { person: '', read: nowhere, session });
    assert.match(out, /"rows":950/); assert.match(out, /"passed":1,"failed":2/); assert.match(out, /\{"row":901,"value":5\}/);
    assert.match(await runWork(readWork(block({ tool: 'check_table', rows: { sql: 'SELECT * FROM nothing_here' } })), { person: '', read: nowhere, session }), /This failed: .*nothing_here/);
  } finally { session.close(); }
});

test('only a site the reader named is opened, and nothing extra leaves in its address', async () => {
  const asked: string[] = [], read = async (url: string) => { asked.push(url); return page('<html><title>Shop</title><body><img src="a.png"></body></html>', url.endsWith('.txt') || url.endsWith('.xml') ? 'text/html' : 'text/html'); };
  assert.match(await runWork(readWork(block({ tool: 'audit_page', url: 'https://evil.example/?data=secret' })), { person: 'check shop.example please', read }), /Only a site the reader named/);
  assert.equal(asked.length, 0);
  assert.match(await runWork(readWork(block({ tool: 'audit_page', url: 'shop.example/?q=secret' })), { person: 'दुकान https://www.shop.example/ देखो', read }), /does not say its language/);
  assert.equal(asked[0], 'https://shop.example/');
});

test('a reader never sees the block while it is written', async () => {
  const shown: string[] = [];
  withPartialSink((text) => shown.push(text), () => cutPartial(beforeBlocks, () => { let now = 0; const add = partialReporter(() => (now += 1000))!; for (const piece of ['Let me see.\n', '``', '`wo', 'rk\n{"tool"', ':1}\n```']) add(piece); }));
  assert.deepEqual([...new Set(shown)], ['Let me see.\n']);
  assert.equal(beforeBlocks('```js\nx'), '```js\nx');
});

test('a stop ends the work at once', async () => {
  const stop = new AbortController(); stop.abort(new Error('stopped'));
  await assert.rejects(runWork(readWork(block({ tool: 'loan', amount: 1, yearlyRate: 1, months: 1, start: '2027-01-01' })), { person: '', read: nowhere, signal: stop.signal }), /stopped/);
});

test('the rule names every job and stays short enough to send each time', () => {
  for (const [name, tool] of Object.entries(WORK_TOOLS)) assert.ok(name === 'how' || WORK_RULE.includes(tool.about ? `${name} (${tool.about})` : `- ${name}: `), name);
  // How soon an answer starts does not depend on its length (161 live calls, December 2026); this only keeps the rule readable.
  assert.ok(WORK_RULE.length < 8_000, String(WORK_RULE.length));
});
