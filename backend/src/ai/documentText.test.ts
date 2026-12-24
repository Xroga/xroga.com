import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { prepareAttachments } from './attachments.js';
import { documentEvidence, honestQuotes, pdfText, placesOf, quoteSources, wordText } from './documentText.js';

async function pdf(pages: Array<Array<[number, number, string]>>): Promise<Uint8Array> {
  const file = await PDFDocument.create(), font = await file.embedFont(StandardFonts.Helvetica);
  for (const words of pages) { const page = file.addPage([400, 400]); for (const [x, y, text] of words) page.drawText(text, { x, y, size: 10, font }); }
  return file.save({ useObjectStreams: false });
}

test('a PDF keeps its page numbers, its table cells apart, and names a page with no text', async () => {
  const text = await pdfText(await pdf([[[20, 300, 'Plan'], [150, 300, 'Price'], [20, 280, 'Basic'], [150, 280, '12']], [], [[20, 300, 'The end']]]));
  assert.equal(text, '[Page 1]\nPlan | Price\nBasic | 12\n\n[Page 3]\nThe end\n\n[no readable text on page 2: a picture, a scan or an empty page. Say so if the answer may be there.]');
});

test('a scan gives nothing, and pages past the limit are said', async () => {
  assert.equal(await pdfText(await pdf([[], []])), '');
  assert.match(await pdfText(await pdf([[[20, 300, 'one']], [[20, 300, 'two']]]), 1), /has 2 pages; only the first 1 were read/);
});

test('a Word file keeps headings, lists, tables and special letters, without deleted text', () => {
  const p = (text: string, props = '') => `<w:p><w:pPr>${props}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  const xml = p('Terms', '<w:pStyle w:val="Heading2"/>') + p('R&amp;D &#8364;5') + p('First', '<w:numPr/>')
    + `<w:tbl><w:tr><w:tc>${p('Name')}</w:tc><w:tc>${p('Fee')}</w:tc></w:tr><w:tr><w:tc>${p('Ali')}</w:tc><w:tc></w:tc></w:tr></w:tbl><w:p><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:t>kept</w:t></w:r></w:p>`;
  assert.equal(wordText(xml), '## Terms\nR&D €5\n- First\nName | Fee\nAli | \nkept');
});

const filler = (page: number) => Array.from({ length: 30 }, (_, i) => `Ordinary line ${i} about gardens and weather on sheet ${page}.`).join('\n');
const long = Array.from({ length: 80 }, (_, i) => `[Page ${i + 1}]\n${i === 70 ? '7.2 Cancellation Rules\n' + filler(i) + '\nThe zebra clause ends the contract after ninety days.' : filler(i)}`).join('\n\n');

test('the answer at the end of a long document is found, with its page and heading', () => {
  const [text] = documentEvidence([{ name: 'a', text: long }], 'what does the zebra clause do', 12_000);
  assert.ok(text!.length <= 12_000);
  assert.match(text!, /zebra clause ends the contract/);
  assert.match(text!, /\[… page 71, “7\.2 Cancellation Rules”\]/);
  assert.match(text!, /Part of a long document/);
});

test('a question that names nothing in it is answered from all of the document', () => {
  const [text] = documentEvidence([{ name: 'a', text: long }], 'خلاصہ', 20_000);
  const pages = [...text!.matchAll(/page (\d+)/g)].map((found) => Number(found[1]));
  assert.ok(Math.max(...pages) > 65 && pages.length > 8, String(pages));
});

test('short documents are whole, a long one uses what they leave, and a copy is one source', () => {
  const small = 'The refund limit is five hundred. '.repeat(10);
  const [a, b, c] = documentEvidence([{ name: 'small.txt', text: small }, { name: 'long.pdf', text: long }, { name: 'copy.txt', text: small }], 'zebra', 30_000);
  assert.equal(a, small);
  assert.ok(b!.length > 20_000);
  assert.match(c!, /same content as small\.txt/);
});

test('places follow pages, slides and headings', () => {
  assert.deepEqual(placesOf(['[Slide 2]\nx', 'y']), ['', 'slide 2']);
  assert.deepEqual(placesOf(['[Page 1]\nx', 'y\n2 Method Used\nz', 'w']), ['', 'page 1', 'page 1, “2 Method Used”']);
});

test('a quotation that is not in the source loses its marks, and a real one keeps them', () => {
  const source = ['[Page 1]\nThe tenant must give notice sixty\n\n[Page 2]\ndays before leaving the flat.'];
  const real = '“The tenant must give notice sixty days before leaving” (page 1)', cut = '“The tenant must give … before leaving the flat”';
  assert.deepEqual(honestQuotes(`${real} ${cut} “notice”`, source), { answer: `${real} ${cut} “notice”`, changed: 0 });
  assert.deepEqual(honestQuotes('It says “the tenant may leave at any time without notice”.', source), { answer: 'It says the tenant may leave at any time without notice.', changed: 1 });
});

test('attachments past the limit send the passage that answers, within the limit', async () => {
  const url = `data:text/plain;base64,${Buffer.from(long).toString('base64')}`;
  const read = await prepareAttachments([{ url, name: 'a.txt' }, { url, name: 'b.txt' }], { maxDocChars: 15_000, question: 'zebra clause' });
  assert.ok(read.documentBlock.length <= 15_000);
  assert.match(read.documentBlock, /zebra clause ends/);
  assert.match(read.documentBlock, /same content as a\.txt/);
});

test('other work goes on while a long PDF is read', async () => {
  const bytes = await pdf(Array.from({ length: 40 }, (_, i) => [[20, 300, `Page ${i}`]]));
  let turns = 0, reading = true;
  const others = (async () => { while (reading) { await new Promise((done) => setImmediate(done)); turns++; } })();
  await pdfText(bytes);
  reading = false;
  await others;
  assert.ok(turns >= 40, `only ${turns} turns for other work`);
});

test('a quotation from a row that was not shown keeps its marks, and a table too long to hold is not judged', () => {
  const said = 'One buyer wrote “the parcel came two weeks late, again”.';
  assert.equal(honestQuotes(said, quoteSources(['sales.csv: 9,000 rows'])!).changed, 1);
  assert.equal(honestQuotes(said, quoteSources(['sales.csv: 9,000 rows'], [{ csv: 'id,note\n7,"The parcel came two weeks late, again"' }])!).changed, 0);
  assert.equal(quoteSources([], [{ csv: 'x'.repeat(400_001) }]), undefined);
});
