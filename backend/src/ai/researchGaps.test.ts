import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readPageNotes } from './pageText.js';
import { missingFrom } from './researchGaps.js';

const found = [{ url: 'https://a.example/1', title: 'Rail fares 2026', excerpts: ['A ticket to Lahore costs 900.'] }, { url: 'https://b.example/2' }];

test('only what is new and well formed is searched again', async () => {
  let asked = '';
  const queries = await missingFrom('Compare rail and bus fares', ['rail fares 2026'], found, async (messages) => {
    asked = messages[1]!.content;
    return { text: 'search: bus fares Lahore 2026\n- search: "official railway tariff"\nsearch: Rail fares 2026\nsearch: ' + 'x'.repeat(200) + '\nI think that is all.' };
  });
  assert.deepEqual(queries, ['bus fares Lahore 2026', 'official railway tariff']);
  assert.match(asked, /Already searched:\n- rail fares 2026[\s\S]*A ticket to Lahore costs 900/);
  assert.deepEqual(await missingFrom('q', [], found, async () => ({ text: 'NONE' })), []);
});

test('the second look goes through the same checks, before the one evidence copy is kept', () => {
  const source = readFileSync(new URL('./parallelApproval.ts', import.meta.url), 'utf8');
  const again = source.indexOf('await lookAgain(');
  assert.ok(again > 0 && again < source.indexOf('if(keepEvidence)'));
  assert.match(source.slice(again, again + 700), /workspacePublicSearchQuery\(prompt,officialOnly,item\)[\s\S]*await check\(\)[\s\S]*dispatch\(query,false\)/);
});

const page = (body: string) => async (url: string) => ({ statusCode: 200, bytes: Buffer.from('<article>' + body + '</article>'), contentType: 'text/html', finalUrl: url });

test('a question in one language finds its passage in another through the searches', async () => {
  const long = Array.from({ length: 600 }, (_, i) => `<p>Paragraph ${i} describes the ordinary history of the town council.</p>`).join('') + '<p>The tidal barrage at Kota generates 240 megawatts.</p>';
  const notes = await readPageNotes('कोटा का बांध कितनी बिजली बनाता है', ['https://a.example/1'], page(long), undefined, ['Kota tidal barrage megawatts']);
  assert.match(notes, /240 megawatts/);
});

test('a wide search reads more pages, and a retracted paper is called one', async () => {
  const body = '<h1>RETRACTED ARTICLE: Cold fusion at home</h1><p>' + 'We measured heat in the cell every hour. '.repeat(12) + '</p>';
  const urls = Array.from({ length: 14 }, (_, i) => `https://p${i}.example/x`);
  assert.equal((await readPageNotes('fusion', urls, page(body))).match(/^PAGE /gm)!.length, 5);
  const wide = await readPageNotes('fusion', urls, page(body), undefined, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  assert.equal(wide.match(/^PAGE /gm)!.length, 12);
  assert.match(wide, /marks this work as retracted/);
  assert.doesNotMatch(await readPageNotes('x', urls.slice(0, 1), page('<p>' + 'He retracted his hand quickly from the stove. '.repeat(10) + '</p>')), /as retracted/);
});
