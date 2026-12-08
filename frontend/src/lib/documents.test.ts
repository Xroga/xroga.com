import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentKind, textFile, wordText } from './documents';

test('documents are recognised by what they are', () => {
  assert.equal(documentKind({ type: '', name: 'Report.PDF' }), 'pdf');
  assert.equal(documentKind({ type: '', name: 'letter.docx' }), 'docx');
  assert.equal(documentKind({ type: 'text/csv', name: 'rows' }), 'text');
  assert.equal(documentKind({ type: 'image/png', name: 'a.png' }), undefined);
});

test('a Word document keeps its paragraphs, cells and symbols', () => {
  const xml = '<w:body><w:p><w:r><w:t>Total &amp; tax</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:r><w:t>A</w:t></w:r></w:tc><w:tc><w:r><w:t>B</w:t></w:r></w:tc></w:tr></w:tbl></w:body>';
  assert.equal(wordText(xml), 'Total & tax\nA\tB');
});

test('a shortened document says that it is shortened', async () => {
  assert.equal(await textFile('a.txt', 'short', 100).text(), 'short');
  assert.match(await textFile('a.txt', 'x'.repeat(50), 10).text(), /^\[Only the first 10 characters are included.*\]\n\nx{10}$/s);
});
