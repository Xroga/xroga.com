import assert from 'node:assert/strict';
import test from 'node:test';
import { beforeReferences, checkWorks, readCitedWorks, REFERENCE_MARK, sameTitle } from './references';

const item = (DOI: string, title: string, family: string, year: number, more = {}) => ({ DOI, title: [title], author: [{ family }], issued: { 'date-parts': [[year]] }, ...more });
function register(found: unknown[], search: Record<string, unknown[]> = {}) {
  const asked: string[] = []; let now = 0, most = 0;
  return { asked, most: () => most, get: async (url: string) => {
    asked.push(url); most = Math.max(most, ++now); await new Promise((done) => setTimeout(done, 2)); now--;
    const at = new URL(url), query = at.searchParams.get('query.bibliographic');
    if (at.hostname === 'api.datacite.org') return url.includes('1706.03762') ? { status: 200, json: async () => ({ data: { attributes: { titles: [{ title: 'Attention Is All You Need' }], creators: [{ familyName: 'Vaswani', name: 'Vaswani, Ashish' }], publicationYear: 2017 } } }) } : { status: 404, json: async () => ({}) };
    return { status: 200, json: async () => ({ message: { items: query ? Object.entries(search).find(([words]) => query.includes(words))?.[1] ?? [] : found } }) };
  } };
}

test('entries are read in any language, and a broken line is counted and not guessed', () => {
  const read = readCitedWorks(`${REFERENCE_MARK}\n{"key":"1","title":"深層学習","author":"岡谷貴之","year":"2015"}\n{"title":"Attention is all you need","doi":"arXiv:1706.03762v5"}\n{"title": broken}\n{"doi":"https://doi.org/10.1016/S0140-6736(97)11096-0."}`)!;
  assert.equal(read.unread, 1);
  assert.deepEqual(read.works.map((work) => [work.title, work.year, work.doi]), [['深層学習', 2015, undefined], ['Attention is all you need', undefined, '10.48550/arxiv.1706.03762'], ['', undefined, '10.1016/s0140-6736(97)11096-0']]);
  assert.equal(readCitedWorks('An ordinary answer.'), undefined);
  assert.equal(beforeReferences(`I am checking them.\n${REFERENCE_MARK}\n{"title":"x"}`), 'I am checking them.');
});

test('titles agree across accents, signs and a missing subtitle, and not when they only share a subject', () => {
  assert.equal(sameTitle('Élan vital: a history', 'Elan Vital — A History'), 1);
  assert.ok(sameTitle('Deep residual learning', 'Deep Residual Learning: for image recognition') >= 0.8);
  assert.ok(sameTitle('Deep learning for protein structure in yeast', 'Deep learning for image quality in retail') < 0.8);
});

test('a retracted work, a DOI of another work, a wrong year and a work nobody knows are each said', async () => {
  const web = register([
    item('10.1016/S0140-6736(97)11096-0', 'RETRACTED: Ileal-lymphoid-nodular hyperplasia', 'Wakefield', 1998, { 'updated-by': [{ type: 'correction' }, { type: 'retraction' }] }),
    item('10.1038/nature14539', 'Deep learning', 'LeCun', 2015),
  ], { 'Marketing to otters': [item('10.1/other', 'Marketing to people', 'Ray', 2001)], 'Honest title': [item('10.1/h', 'Honest title of a study', 'Lovelace', 2001)] });
  const note = await checkWorks([
    { key: '1', title: 'Ileal-lymphoid-nodular hyperplasia', author: 'Wakefield', year: 1998, doi: '10.1016/s0140-6736(97)11096-0' },
    { key: '2', title: 'Honest title of a study', author: 'Lovelace', year: 2010, doi: '10.1038/nature14539' },
    { key: '3', title: 'Marketing to otters', author: 'Nobody', year: 2020, doi: '10.9999/none' },
    { key: '4', title: 'Attention is all you need', author: 'Vaswani et al.', year: 2017, doi: '10.48550/arxiv.1706.03762' },
  ], { get: web.get });
  const line = (key: string) => note.split('\n').find((one) => one.startsWith(`[${key}]`))!;
  assert.match(line('1'), /RETRACTED/);
  assert.match(line('2'), /belongs to another work, "Deep learning"/); assert.match(line('2'), /Found: "Honest title of a study"/); assert.match(line('2'), /the year is 2001/);
  assert.match(line('3'), /in neither register\. Not found under this title/);
  assert.match(line('4'), /Found: "Attention Is All You Need", 2017/); assert.doesNotMatch(line('4'), /Differs/);
  assert.equal(web.most(), 1, 'the registers ask the public for one request at a time');
  assert.equal(web.asked.filter((url) => url.includes('filter=')).length, 1);
});

test('a register that does not answer gives "not checked", never "not found", and time is bounded', async () => {
  const down = await checkWorks([{ title: 'Some work here', doi: '10.1/a' }, { title: 'Another work here' }], { get: async () => { throw new Error('offline'); } });
  assert.equal(down.match(/Not checked/g)?.length, 2); assert.doesNotMatch(down, /Not found under|neither register\./);
  const late = await checkWorks([{ title: 'Some work here' }], { most: 0, get: async () => { throw new Error('must not be asked'); } });
  assert.match(late, /Not checked/);
});
