import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { documentKind, pagesAsked, readDocument, textFile, withInnerPictures, wordText } from './documents';

test('documents are recognised by what they are', () => {
  assert.equal(documentKind({ type: '', name: 'Report.PDF' }), 'pdf');
  assert.equal(documentKind({ type: '', name: 'letter.docx' }), 'docx');
  assert.equal(documentKind({ type: 'text/csv', name: 'rows' }), 'text');
  assert.equal(documentKind({ type: 'image/png', name: 'a.png' }), undefined);
});

test('a Word document keeps its paragraphs, cells and symbols', () => {
  const xml = '<w:body><w:p><w:r><w:t>Total &amp; tax</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body>';
  assert.equal(wordText(xml), 'Total & tax\nA | B');
});

test('a shortened document says that it is shortened', async () => {
  assert.equal(await textFile('a.txt', 'short', 100).text(), 'short');
  assert.match(await textFile('a.txt', 'x'.repeat(50), 10).text(), /^\[Only the first 10 characters are included.*\]\n\nx{10}$/s);
});

test('a question about a figure or a page finds the page it stands on', () => {
  const pages = ['Intro. As Figure 3 shows, it grew.', 'Fig. 3. Growth by year\nText', 'Table 3 | Costs', '图 2 结构'];
  assert.deepEqual(pagesAsked('What does figure 3 show?', pages), [2]);
  assert.deepEqual(pagesAsked('compare Table 3 with page 1', pages), [3, 1]);
  assert.deepEqual(pagesAsked('图 2 是什么? see page 99, figure 33', pages), [4]);
  assert.deepEqual(pagesAsked('Summarise this', pages), []);
});

test('pictures inside a Word file go along when the question is about them or there are hardly any words', async () => {
  const make = async (words: string) => {
    const zip = new JSZip();
    zip.file('word/document.xml', `<w:p><w:t>${words}</w:t></w:p>`);
    zip.file('word/media/image1.png', new Uint8Array(5_000));
    zip.file('word/media/line.png', new Uint8Array(90));
    return new File([await zip.generateAsync({ type: 'blob' })], 'report.docx');
  };
  const long = await make('word '.repeat(200));
  assert.deepEqual((await withInnerPictures(long, 5, 'Summarise')).map((file) => file.name), ['report.docx']);
  assert.deepEqual((await withInnerPictures(long, 5, 'What is in the diagram?')).map((file) => file.name), ['report.docx', 'report.docx image1.png']);
  assert.equal((await withInnerPictures(await make('Scan'), 5, 'Summarise')).length, 2);
  assert.equal((await withInnerPictures(await make('Scan'), 0, 'Summarise')).length, 1);
});

test('a large book, OpenDocument or RTF file is read before it is sent', async () => {
  const odt = new JSZip();
  odt.file('content.xml', '<text:h text:outline-level="1">Plan</text:h><text:p>Words</text:p>');
  const file = new File([await odt.generateAsync({ type: 'blob' })], 'plan.odt');
  assert.equal(documentKind(file), 'odf');
  assert.equal(await (await readDocument(file, 'odf', 1_000, 1))[0]!.text(), '# Plan\nWords');
  assert.equal(await (await readDocument(new File(['{\\rtf1 Hello}'], 'a.rtf'), 'rtf', 1_000, 1))[0]!.text(), 'Hello');
});
