import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, hexNumber, peopleOf, readModel, rowsFor, tokensOf } from './names';
import { apartOnly, cut, drawn, tagged, gridOf, isProse, tablePages, texOf } from './trained';
import type { Found } from '../local/ai';
import type { Word } from './engine';

const found = (name: string, x: number, y: number, w: number, h: number): Found => ({ name, sure: 0.9, region: [x, y, w, h] });
const word = (text: string, x: number, y: number, w = text.length * 5): Word => ({ text, x, y, w, h: 10, size: 10 });
const area = { x: 0, y: 0, w: 300, h: 100 };
const columns = [found('table column', 0, 0, 0.4, 1), found('table column', 0.4, 0, 0.3, 1), found('table column', 0.7, 0, 0.3, 1)];
const rows = (...at: Array<[number, number]>) => at.map(([y, h]) => found('table row', 0, y, 1, h));

test('words go into the rows and columns the model saw, and letters held apart are written together', () => {
  const grid = gridOf([...columns, ...rows([0, 0.3], [0.3, 0.3])], [word('Model', 5, 8), word('BLEU', 130, 8), word('Cost', 220, 8), word('Larg', 5, 40, 20), word('e', 25, 40, 5), word('24.6', 130, 40)], area);
  assert.deepEqual(grid, [['Model', 'BLEU', 'Cost'], ['Large', '24.6', '']]);
});

test('a row the model saw that holds several rows of figures is divided, and a wrapped heading is not', () => {
  const grid = gridOf([...columns, ...rows([0, 0.3], [0.3, 0.5])], [word('Name', 5, 2), word('Training', 130, 2), word('steps', 130, 16), word('Total', 220, 2), word('a', 5, 36), word('1.5', 130, 36), word('2.5', 220, 36), word('b', 5, 52), word('3.5', 130, 52), word('4.5', 220, 52)], area);
  assert.deepEqual(grid, [['Name', 'Training steps', 'Total'], ['a', '1.5', '2.5'], ['b', '3.5', '4.5']]);
});

test('a first row of figures is not taken for a heading across the table', () => {
  const grid = gridOf([...columns, ...rows([0, 0.3], [0.3, 0.3]), found('table projected row header', 0, 0.3, 1, 0.3)], [word('Model', 5, 8), word('BLEU', 130, 8), word('Cost', 220, 8), word('ByteNet', 5, 40), word('23.75', 130, 40)], area);
  assert.deepEqual(grid[1], ['ByteNet', '23.75', '']);
});

test('two columns of running text are not a table, and a table of words or figures is', () => {
  const long = 'The Federal Reserve has enforcement authority over the financial institutions it supervises and affiliated parties of them.';
  assert.equal(isProse([[long, long], [long, '']]), true);
  assert.equal(isProse([['Portfolio', 'Definition'], ['SMBs', 'SMBs within LISCC organizations']]), false);
  assert.equal(isProse([['a', '1.5'], ['b', '2']]), false);
});

test('a drawing of repeated letters is not a table, and only likely pages are looked at', () => {
  assert.equal(drawn([['', '0', '1'], ['', 'E', 'E', 'E', 'E', 'E']]), true);
  assert.equal(drawn([['Name', 'A'], ['x', '1']]), false);
  const page = (number: number, ...texts: string[]) => ({ number, width: 1, height: 1, words: texts.map((text) => word(text, 0, 0)) });
  const pages = [page(1, 'Introduction'), page(2, 'Table', '2', 'shows'), page(3, 'words'), page(4, ...Array.from({ length: 25 }, (_, i) => String(i))), page(5, 'x')];
  assert.deepEqual(tablePages(pages, new Set([5]), 30).map((one) => one.number), [2, 4, 5]);
  assert.equal(tablePages(pages.slice(0, 3), new Set(), 30).length, 3);
});

test('fewer than two rows or columns is no table', () => {
  assert.deepEqual(gridOf([columns[0]!, ...rows([0, 0.5], [0.5, 0.5])], [word('a', 1, 1)], area), []);
});

test('a part cut from a picture says where it lies', () => {
  const { picture, at } = cut({ width: 10, height: 20, data: new Uint8ClampedArray(800) }, [0.2, 0.5, 0.5, 0.25], 0);
  assert.deepEqual([picture.width, picture.height, at], [5, 5, [0.2, 0.5, 0.5, 0.25]]);
});

test('formulas are written as LaTeX, and an unsure one is marked', () => {
  const text = texOf([{ page: 3, latex: 'E=mc^2', sure: 0.9, region: [0, 0, 1, 1] }, { page: 4, latex: 'x', sure: 0, region: [0, 0, 1, 1] }]);
  assert.match(text, /% Page 3\n\\\[\nE=mc\^2\n\\\]/);
  assert.match(text, /% Page 4 — check/);
});

test('a box inside another is written once, and an equation number becomes a tag', () => {
  const box = (sure: number, y: number, h: number) => ({ sure, region: [0, y, 1, h] as [number, number, number, number] });
  assert.deepEqual(apartOnly([box(0.5, 0.1, 0.2), box(0.9, 0.1, 0.1), box(0.8, 0.5, 0.1)]).map((one) => one.sure), [0.9, 0.8]);
  assert.equal(tagged('V \\qquad \\quad ( 1 )'), 'V \\tag{1}');
  assert.equal(tagged('f ( 1 )'), 'f ( 1 )');
});

test('a model file in Wapiti form is read and decoded', () => {
  assert.equal(hexNumber('-0x1.8p+1'), -3);
  // Two labels, one template on the token and one on the move from the label before.
  const model = readModel(['#mdl#2#8', '#rdr#2/0/0', '9:u:%x[0,0],', '1:b,', '#qrk#2', '1:A,', '1:B,', '#qrk#3', '5:u:ann,', '5:u:lee,', '1:b,', '4', '0=0x1p+1', '3=0x1p+1', '5=0x1p+0', ''].join('\n'));
  assert.deepEqual(decode(model, [['ann'], ['lee']]), ['A', 'B']);
  assert.throws(() => readModel('not a model'), /cannot|can be read/);
});

test('tokens, features and people', () => {
  assert.deepEqual(tokensOf('Aidan N. Gomez∗, A-B'), ['Aidan', 'N', '.', 'Gomez', '∗', ',', 'A', '-', 'B']);
  const lists = { first: new Set(['ann']), last: new Set(['lee']), titles: new Set<string>(), suffixes: new Set<string>() };
  const row = rowsFor(['Ann', 'LEE', ','], lists);
  assert.equal(row[0]!.length, 20);
  assert.deepEqual([row[0]![10], row[1]![11], row[0]![15], row[1]![16], row[2]![19]], ['LINESTART', 'ALLCAP', '1', '1', 'COMMA']);
  assert.deepEqual(peopleOf(['J', '.', 'Doe', 'Ann', '-', 'Marie', 'Lee'], ['I-<forename>', '<forename>', 'I-<surname>', 'I-<forename>', '<forename>', '<forename>', 'I-<surname>']), ['J. Doe', 'Ann-Marie Lee']);
});
