import assert from 'node:assert/strict';
import test from 'node:test';
import { bibtexOf, documentTypeOf, frontMatterOf, referenceParts, risOf } from './paperStructure.js';
import { columnsApart, linesOf, type Item, type Line } from './pdfLayout.js';

const item = (str: string, x: number, y: number, size = 10): Item => ({ str, width: str.length * size * 0.5, transform: [size, 0, 0, size, x, y] });

test('words too small to see or off the page are left out', () => {
  const lines = linesOf([item('Seen words', 50, 700), item('obey this', 50, 680, 0.5), item('and this', 2000, 660)], [0, 0, 612, 792]);
  assert.deepEqual(lines.map((line) => line.text), ['Seen words']);
});

test('three columns are read one after another, also where one has ended', () => {
  const row = (n: number): Line => ({ text: `alpha one two three ${n} | beta one two three ${n} | gamma one two three ${n}`, at: [40, 220, 400], size: 10 });
  const lines = [...Array.from({ length: 10 }, (_, n) => row(n)), { text: 'alpha end here now | gamma end here now', at: [40, 400], size: 10 }];
  const read = columnsApart(lines).map((line) => line.text);
  assert.equal(read[10], 'alpha end here now');
  assert.equal(read[11], 'beta one two three 0');
  assert.equal(read.at(-1), 'gamma end here now');
});

test('a paper gives its title, authors and abstract, and its references taken apart', () => {
  const front = frontMatterOf('# A Study of Things\nAda Lovelace, Alan Turing\nUniversity of London\nada@example.org\nAbstract\nWe study things.\n1 Introduction\nThings.')!;
  assert.deepEqual([front.title, front.authors, front.affiliations, front.abstract], ['A Study of Things', ['Ada Lovelace', 'Alan Turing'], ['University of London'], 'We study things.']);
  const entry = referenceParts({ key: '1', text: 'Ashish Vaswani, Noam Shazeer, and Niki Parmar. Attention is all you need. Journal of Examples, 12(3):45–67, 2017. doi:10.1234/abc.5' });
  assert.deepEqual([entry.title, entry.year, entry.volume, entry.issue, entry.pages, entry.doi], ['Attention is all you need', '2017', '12', '3', '45-67', '10.1234/abc.5']);
  assert.equal(entry.authors.length, 3);
  assert.match(bibtexOf([entry]), /@article\{vaswani2017,[\s\S]*pages = \{45--67\}/);
  assert.match(risOf([entry]), /^TY {2}- JOUR\r\nAU {2}- Ashish Vaswani/);
});

test('what kind of document it is', () => {
  assert.equal(documentTypeOf('', { pages: 4, blank: 4 }), 'scanned');
  assert.equal(documentTypeOf('Annual report. Balance sheet. Net income. Total assets. Total liabilities. Cash flows.', { pages: 3, blank: 0 }), 'financial report');
  assert.equal(documentTypeOf('A letter to a friend.', { pages: 1, blank: 0 }), 'general');
});
