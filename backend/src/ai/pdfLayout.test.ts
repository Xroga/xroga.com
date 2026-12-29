import assert from 'node:assert/strict';
import { test } from 'node:test';
import { columnsApart, linesOf, pagesText, type Item } from './pdfLayout.js';
import { relevantPassages, tokens } from './pagePassages.js';

const item = (str: string, x: number, y: number, size = 10): Item => ({ str, width: str.length * size * 0.5, transform: [size, 0, 0, size, x, y] });
/** A page of lines, from the top; an array is a row of cells. */
const page = (...rows: Array<string | string[] | [string, number][]>): Item[] => rows.flatMap((row, at) => {
  const y = 700 - at * 14;
  if (typeof row === 'string') return [item(row, 50, y)];
  if (Array.isArray(row[0])) return (row as [string, number][]).map(([text, size]) => item(text, 50, y, size));
  return (row as string[]).map((cell, index) => item(cell, 50 + index * 150, y));
});
const read = (...pages: Item[][]) => pagesText(pages.map((items) => linesOf(items)));

test('a raised number stays with its word, and the line goes on after it', () => {
  const lines = linesOf([item('about 10', 50, 700), item('6', 90.5, 704, 6), item('cells were seen', 96, 700), item('H', 50, 680), item('2', 55.2, 677, 6), item('O', 58.5, 680)]);
  assert.deepEqual(lines.map((line) => line.text), ['about 10^6 cells were seen', 'H2O']);
});

test('lines repeated on every page are said once, and a sentence that crosses the page is whole', () => {
  const body = (n: number) => page('Journal of Things, vol. 4', `Sentence number ${'abcd'[n]} begins here and`, `is the end of ${'wxyz'[n]}.`, `Page ${n + 1} of 4`);
  const { pages, every } = read(body(0), body(1), body(2), body(3));
  assert.equal(pages[1], 'Sentence number b begins here and\nis the end of x.');
  assert.deepEqual(every, ['Journal of Things, vol. 4']);
  // A number that does not count the pages is content.
  assert.equal(read(...[7, 3, 9, 1].map((n) => page('Text of its own ' + 'abcd'[n % 4], `Total: ${n}`))).pages[2], 'Text of its own b\nTotal: 9');
  // Two pages that open alike are not yet a frame.
  assert.match(read(body(0), body(1)).pages[0]!, /Journal/);
});

test('a table that goes on over the page keeps its column names, and a repeated head is not a row', () => {
  const { pages } = read(page('Costs', ['Year', 'Cost', 'Note'], ['2020', '5', 'a']), page(['2021', '6', 'b'], ['2022', '7', 'c'], 'After it.'), page(['Other', 'Table', 'Here']));
  assert.equal(pages[1], '[The table of page 1 goes on. Its columns: Year | Cost | Note]\n2021 | 6 | b\n2022 | 7 | c\nAfter it.');
  assert.equal(pages[2], 'Other | Table | Here');
  assert.equal(read(page(['Year', 'Cost'], ['2020', '5']), page(['Year', 'Cost'], ['2021', '6']), page(['2022', '7'])).pages.join('\n--\n'),
    'Year | Cost\n2020 | 5\n--\n[The table of page 1 goes on. Its columns: Year | Cost]\n2021 | 6\n--\n[The table of page 2 goes on. Its columns: Year | Cost]\n2022 | 7');
});

test('two columns of prose given row by row are read one after the other; a table is not', () => {
  const rows = Array.from({ length: 12 }, (_, n) => [item(`left side of the page ${n}`, 50, 700 - n * 14), item(`right side of the page ${n}`, 320, 700 - n * 14)]).flat();
  const lines = columnsApart(linesOf(rows)).map((line) => line.text);
  assert.deepEqual([lines[0], lines[11], lines[12], lines.length], ['left side of the page 0', 'left side of the page 11', 'right side of the page 0', 24]);
  const table = linesOf(Array.from({ length: 12 }, (_, n) => [item(`Row ${n}`, 50, 700 - n * 14), item(String(n), 320, 700 - n * 14)]).flat());
  assert.equal(columnsApart(table).length, 12);
});

test('headings are told by their size, over two lines too, and a broken word is made whole only when it is one', () => {
  const { pages } = read(page([['A Long Title', 20]], [['Over Two Lines', 20]], 'The informa-', 'tion is well-', 'known, and information counts.', [['Results', 13]], 'They are here in plain text.'));
  assert.equal(pages[0], '# A Long Title Over Two Lines\nThe information\nis well-\nknown, and information counts.\n## Results\nThey are here in plain text.');
});

test('a question finds its passage in a language without spaces, and in singular or plural', () => {
  assert.deepEqual(tokens('電池の費用'), ['電池', '池の', 'の費', '費用']);
  assert.deepEqual(tokens('Batteries costs glass status Über'), ['battery', 'cost', 'glass', 'status', 'uber']);
  const text = Array.from({ length: 60 }, (_, n) => (n === 40 ? '電池の費用は五千円です。' : '天気はとても良いです。今日は散歩をしました。') + 'あ'.repeat(200)).join('\n');
  assert.match(relevantPassages(text, '電池の費用はいくら', 3000), /五千円/);
});

test('the line numbers of a manuscript are left out, and a table that counts its rows keeps them', () => {
  const letter = (n: number) => String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + Math.floor(n / 26));
  const { pages } = read(...[0, 1].map((p) => page(...Array.from({ length: 20 }, (_, n) => (n === 5 ? String(p * 20 + n + 1) : `Words of line ${letter(p * 20 + n)} ${p * 20 + n + 1}`)))));
  assert.match(pages[0]!, /^Words of line aa\nWords of line ba\n/);
  assert.doesNotMatch(pages.join('\n'), /\d/);
  const table = page('Some words first.', ...Array.from({ length: 12 }, (_, n) => [String(n + 1), 'thing ' + letter(n)]), 'And after.');
  assert.match(read(table).pages[0]!, /\n12 \| thing la\n/);
});

test('letters set as one piece and hidden hyphens do not hide a word', () => {
  const { pages } = read(page('An ef\uFB01cient \uFB02ow of co\u00ADoperation in the bio\u00AD', 'mass of the well-', 'known lake'), page('x'));
  assert.equal(pages[0], 'An efficient flow of cooperation in the biomass\nof the well-\nknown lake');
  assert.ok(relevantPassages(pages[0]!, 'efficient biomass', 500).includes('efficient'));
});

test('a cell that went on below is one cell, and the table goes on; a list in a column stays a list', () => {
  const table = (...more: Item[]) => [...page(['Part', 'What it is for', 'Price'], ['Pump', 'Moves the cooling water', '40'], [''], ['Fan', 'Cools', '9']).filter((one) => one.str), ...more];
  const sorted = (items: Item[]) => items.sort((a, b) => b.transform[5]! - a.transform[5]! || a.transform[4]! - b.transform[4]!);
  assert.equal(read(sorted(table(item('through the engine', 200, 672))))
    .pages[0], 'Part | What it is for | Price\nPump | Moves the cooling water through the engine | 40\nFan | Cools | 9');
  assert.equal(read(sorted(table(item('Second use', 200, 672)))).pages[0], 'Part | What it is for | Price\nPump | Moves the cooling water | 40\nSecond use\nFan | Cools | 9');
  assert.equal(read(page(['Fruit', 'apple']).concat(item('pear', 200, 686))).pages[0], 'Fruit | apple\npear');
});
