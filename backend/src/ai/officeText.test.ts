import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { docxText, odfText, pptxText } from './officeText.js';
import { prepareAttachments } from './attachments.js';

/** A real ZIP with a central directory; the local headers carry no sizes (data descriptor), as many Office tools write them. */
function zip(entries: Record<string, string>, tableAtEnd = true): Buffer {
  const locals: Buffer[] = [], table: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const n = Buffer.from(name), data = deflateRawSync(Buffer.from(text, 'utf8'));
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(n.length, 26);
    if (!tableAtEnd) local.writeUInt32LE(data.length, 18);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, data); table.push(central, n); offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(table);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...(tableAtEnd ? [dir, end] : [])]);
}

test('a Word file keeps paragraph breaks, table cells and the entities in its text', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Plan &amp; budget</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cost</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  const text = docxText(zip({ 'word/document.xml': xml }));
  assert.match(text, /Plan & budget\n/);
  assert.match(text, /Item/); assert.match(text, /Cost/);
});

test('slides come in order, not alphabetical, with notes labelled', () => {
  const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  const text = pptxText(zip({ 'ppt/slides/slide10.xml': slide('ten'), 'ppt/slides/slide2.xml': slide('two'), 'ppt/slides/slide1.xml': slide('one'), 'ppt/notesSlides/notesSlide2.xml': slide('say hello') }));
  assert.ok(text.indexOf('one') < text.indexOf('two') && text.indexOf('two') < text.indexOf('ten'));
  assert.match(text, /Notes for slide 2:\nsay hello/);
});

test('an OpenDocument text file is read', () => {
  assert.match(odfText(zip({ 'content.xml': '<office:text><text:p>First</text:p><text:p>Second <text:span>part</text:span></text:p></office:text>' })), /First\nSecond part/);
});

test('a ZIP whose entries have no table at the end is still read', () => {
  assert.match(docxText(zip({ 'word/document.xml': '<w:p><w:r><w:t>old style</w:t></w:r></w:p>' }, false)), /old style/);
});

test('a spreadsheet and a slide deck attached to a chat are read, and an unknown type is said out loud', async () => {
  const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet('Sales');
  sheet.addRow(['Region', 'Total']); sheet.addRow(['North', 1200]); sheet.addRow(['South', { formula: 'B2*2', result: 2400 }]);
  const xlsx = Buffer.from(await book.xlsx.writeBuffer());
  const url = (buffer: Buffer) => `data:application/octet-stream;base64,${buffer.toString('base64')}`;
  const prepared = await prepareAttachments([
    { url: url(xlsx), name: 'sales.xlsx' },
    { url: url(zip({ 'ppt/slides/slide1.xml': '<a:p><a:r><a:t>Launch plan</a:t></a:r></a:p>' })), name: 'deck.pptx' },
    { url: `data:application/octet-stream;base64,${Buffer.from('x').toString('base64')}`, name: 'thing.xyz' },
  ]);
  const by = (name: string) => prepared.documents.find(doc => doc.name === name)!.text;
  assert.match(by('sales.xlsx'), /Sheet "Sales"/); assert.match(by('sales.xlsx'), /North\t1200/); assert.match(by('sales.xlsx'), /South\t2400/);
  assert.match(by('deck.pptx'), /Slide 1:\nLaunch plan/);
  assert.match(by('thing.xyz'), /Could not read thing\.xyz/);
});
