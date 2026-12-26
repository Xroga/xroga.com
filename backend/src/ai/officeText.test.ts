import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import JSZip from 'jszip';
import { prepareAttachments } from './attachments.js';
import { epubText, odfText, rtfText, wordText } from './officeText.js';

const p = (text: string, more = '') => `<w:p>${more}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const cell = (text: string, given = '') => `<w:tc><w:tcPr>${given}</w:tcPr>${text ? p(text) : '<w:p/>'}</w:tc>`;

test('merged cells, notes and comments of a Word file are kept where they belong', () => {
  const xml = `<w:body><w:tbl><w:tr>${cell('Region')}${cell('Sales', '<w:gridSpan w:val="2"/>')}</w:tr><w:tr>${cell('North', '<w:vMerge w:val="restart"/>')}${cell('Q1')}${cell('10')}</w:tr><w:tr>${cell('', '<w:vMerge/>')}${cell('Q2')}${cell('12')}</w:tr></w:tbl>`
    + `<w:p><w:r><w:t>Growth held</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:commentReference w:id="0"/></w:r></w:p></w:body>`;
  const notes = `<w:footnotes><w:footnote w:type="separator" w:id="0">${p('')}</w:footnote><w:footnote w:id="2">${p('Before tax.')}</w:footnote></w:footnotes>`;
  const comments = `<w:comments><w:comment w:id="0" w:author="Mira &amp; Co">${p('Check this figure')}</w:comment></w:comments>`;
  assert.equal(wordText(xml, { footnotes: notes, comments }), 'Region | Sales | \nNorth | Q1 | 10\nNorth | Q2 | 12\nGrowth held[^2][comment 0]\n## Notes\n[^2] Before tax.\n## Comments\n[comment 0] Mira & Co: Check this figure');
  assert.doesNotMatch(wordText(xml), /\[\^2\]|comment/);
});

test('an OpenDocument text and presentation read in order', () => {
  assert.equal(odfText('<office:text><text:tracked-changes><text:p>old</text:p></text:tracked-changes><text:h text:outline-level="2">Plan</text:h><text:p>One<text:s/>two &amp; three</text:p><text:p/><text:list><text:list-item><text:p>First</text:p></text:list-item></text:list>'
    + '<table:table table:name="Costs"><table:table-row><table:table-cell><text:p>Rent</text:p></table:table-cell><table:table-cell/><table:table-cell><text:p>900</text:p></table:table-cell><table:table-cell table:number-columns-repeated="1000"/></table:table-row></table:table></office:text>'),
  '## Plan\nOne two & three\n- First\n[Table Costs]\nRent |  | 900');
  assert.equal(odfText('<draw:page draw:name="a"><text:p>Hello</text:p></draw:page><draw:page draw:name="b"><text:p>Bye</text:p></draw:page>'), '[Slide 1]\nHello\n[Slide 2]\nBye');
});

const BOOK = {
  'META-INF/container.xml': '<rootfile full-path="OEBPS/book.opf"/>',
  'OEBPS/book.opf': '<dc:title>The River</dc:title><dc:creator>A. Writer</dc:creator><manifest><item id="c2" href="two.xhtml"/><item href="one%20a.xhtml" id="c1"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine>',
  'OEBPS/two.xhtml': '<html><head><title>x</title></head><body><h1>Two</h1><p>It fell.</p></body></html>', 'OEBPS/one a.xhtml': '<html><body><h1>One</h1><p>It rose.</p></body></html>',
};
test('a book is read in the order of its spine', () => {
  assert.equal(epubText(new Map(Object.entries(BOOK))), '# The River\nBy A. Writer\n\n# One\nIt rose.\n\n# Two\nIt fell.');
});

test('RTF gives its words, other scripts and table cells, without fonts and hidden parts', () => {
  const rtf = '{\\rtf1\\ansi\\ansicpg1252{\\fonttbl{\\f0 Arial;}}{\\*\\generator Word;}{\\info{\\title Secret}}\\pard Caf\\\'e9 \\u2361?\\b bold\\b0 text\\par \\trowd A\\cell B\\cell\\row End \\{x\\}\\par}';
  assert.equal(rtfText(rtf), 'Café ह' + 'bold' + 'text\nA | B\nEnd {x}');
});

test('attached books, OpenDocument and RTF reach the answer; the browser reads them the same way', async () => {
  const zip = new JSZip();
  for (const [name, body] of Object.entries(BOOK)) zip.file(name, body);
  const odt = new JSZip();
  odt.file('content.xml', '<text:p>From an odt</text:p>');
  const url = (bytes: Buffer) => 'data:application/octet-stream;base64,' + bytes.toString('base64');
  const read = await prepareAttachments([
    { name: 'river.epub', url: url(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })) },
    { name: 'a.odt', url: url(await odt.generateAsync({ type: 'nodebuffer' })) },
    { name: 'b.rtf', url: url(Buffer.from('{\\rtf1 Plain words}')) },
    { name: 'c.epub', url: url(Buffer.from('not a book')) },
  ]);
  assert.match(read.documentBlock, /It rose\.[\s\S]*From an odt[\s\S]*Plain words[\s\S]*Could not read attachment: no words were found/);
  for (const [server, browser] of [['./officeText.ts', 'officeText.ts'], ['./pdfLayout.ts', 'pdfLayout.ts'], ['./paperStructure.ts', 'papers/paperStructure.ts']]) {
    assert.equal(readFileSync(new URL(server!, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), readFileSync(new URL('../../../frontend/src/lib/' + browser, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  }
});
