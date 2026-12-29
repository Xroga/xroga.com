/**
 * Tables and formulas read with trained models on the person's own device (public/local-ai): Table Transformer finds each
 * table and its rows, columns and joined cells; Docling's layout model finds formulas, and pix2text's model writes them as
 * LaTeX. The models see a picture of the page; the words of a table are still the page's own words, never re-guessed.
 */
import { askLocal, type Area, type Found, type Picture } from '@/lib/local/ai';
import type { PageWords, Word } from './engine';

export type Ask = <Task extends 'tables' | 'cells' | 'layout' | 'formula'>(task: Task, input: Parameters<typeof askLocal<Task>>[1], options?: Parameters<typeof askLocal<Task>>[2]) => ReturnType<typeof askLocal<Task>>;
export type Paint = (number: number, dpi: number) => Promise<{ bytes: Uint8Array; width: number; pixels: [number, number] }>;
export interface Table { rows: string[][]; pages: number[] }
export interface Formula { page: number; latex: string; sure: number; region: Area }

async function pictureOf(bytes: Uint8Array): Promise<Picture> {
  const bitmap = await createImageBitmap(new Blob([bytes.slice()]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height), pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { width, height, data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  return { width, height, data };
}

/** A part of a picture, a little wider than asked, and where it lies as shares of the whole. */
export function cut(image: Picture, [x, y, w, h]: Area, margin: number): { picture: Picture; at: Area } {
  const left = Math.max(0, Math.floor((x - margin) * image.width)), top = Math.max(0, Math.floor((y - margin) * image.height));
  const right = Math.min(image.width, Math.ceil((x + w + margin) * image.width)), bottom = Math.min(image.height, Math.ceil((y + h + margin) * image.height));
  const width = Math.max(1, right - left), height = Math.max(1, bottom - top), data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) data.set(image.data.subarray(((top + row) * image.width + left) * 4, ((top + row) * image.width + left + width) * 4), row * width * 4);
  return { picture: { width, height, data }, at: [left / image.width, top / image.height, width / image.width, height / image.height] };
}

/** The bands of one kind, in order, without the weaker of two that cover the same ground. */
function bands(found: readonly Found[], name: string, axis: 0 | 1): Array<[number, number]> {
  const kept: Array<[number, number]> = [];
  for (const one of found.filter((item) => item.name === name).sort((a, b) => b.sure - a.sure)) {
    const from = one.region[axis]!, to = from + one.region[axis + 2]!;
    if (!kept.some(([a, b]) => Math.min(b, to) - Math.max(a, from) > 0.5 * Math.min(b - a, to - from))) kept.push([from, to]);
  }
  return kept.sort((a, b) => a[0] - b[0]);
}

/**
 * A run of words that the file holds as one piece may cross columns, so it is taken word by word. A run wider than its
 * letters has a gap in it: words of its first half are placed from its left end, the others from its right end.
 */
function single(word: Word): Word[] {
  const parts = [...word.text.matchAll(/\S+/g)];
  if (parts.length < 2) return [word];
  const length = word.text.length, letter = Math.min(word.w / length, word.size * 0.5);
  return parts.map((part) => ({ ...word, text: part[0], x: part.index + part[0].length / 2 < length / 2 ? word.x + letter * part.index : word.x + word.w - letter * (length - part.index), w: letter * part[0].length }));
}

/** A row the model saw may hold several: it is divided into its lines when two columns or more have numbers on several of them. */
function apart(row: Word[][]): Word[][][] {
  const lines: Array<{ middle: number; h: number }> = [];
  for (const word of row.flat().sort((a, b) => a.y - b.y)) {
    const middle = word.y + word.h / 2, last = lines.at(-1);
    if (!last || middle - last.middle > Math.min(last.h, word.h) * 0.75) lines.push({ middle, h: word.h });
  }
  if (lines.length < 2) return [row];
  const lineOf = (word: Word) => lines.reduce((best, line, i) => (Math.abs(word.y + word.h / 2 - line.middle) < Math.abs(word.y + word.h / 2 - lines[best]!.middle) ? i : best), 0);
  const counting = row.filter((cell) => new Set(cell.filter((word) => /\d/.test(word.text) && word.size > lines[0]!.h * 0.6).map(lineOf)).size > 1);
  return counting.length < 2 ? [row] : lines.map((_, i) => row.map((cell) => cell.filter((word) => lineOf(word) === i)));
}

/**
 * The words of a table put into the rows and columns the model saw. `found` are shares of the cut picture, which lies at
 * `area` of the page, in the page's own points.
 */
export function gridOf(found: readonly Found[], words: readonly Word[], area: { x: number; y: number; w: number; h: number }): string[][] {
  const rows = bands(found, 'table row', 1).map(([a, b]) => [area.y + a * area.h, area.y + b * area.h] as const);
  const columns = bands(found, 'table column', 0).map(([a, b]) => [area.x + a * area.w, area.x + b * area.w] as const);
  if (rows.length < 2 || columns.length < 2) return [];
  // The place of a value along rows or columns: inside a band, or else the nearest one.
  const place = (value: number, list: ReadonlyArray<readonly [number, number]>) => list.reduce((best, [a, b], i) => {
    const away = Math.max(a - value, value - b, 0), least = Math.max(list[best]![0] - value, value - list[best]![1], 0);
    return away < least ? i : best;
  }, 0);
  const all = words.flatMap(single);
  const joined = found.filter((one) => one.name === 'table spanning cell' || one.name === 'table projected row header').map(({ name, region: [x, y, w, h] }) => ({ name, x: area.x + x * area.w, y: area.y + y * area.h, w: w * area.w, h: h * area.h }))
    // A heading across a table holds no figures; a row with figures past its first column is an ordinary row.
    .filter((one) => one.name !== 'table projected row header' || !all.some((word) => word.x > columns[0]![1] && word.y + word.h / 2 > one.y && word.y + word.h / 2 < one.y + one.h && /^[$€£¥₹(+−-]*\d[\d.,%)]*$/.test(word.text)));
  const cells: Word[][][] = rows.map(() => columns.map(() => []));
  const top = rows[0]![0] - 3, bottom = rows.at(-1)![1] + 3, left = columns[0]![0] - 6, right = columns.at(-1)![1] + 6;
  for (const word of all) {
    const x = word.x + word.w / 2, y = word.y + word.h / 2;
    if (x < left || x > right || y < top || y > bottom) continue;
    let row = place(y, rows), column = place(x, columns);
    const span = joined.find((one) => x >= one.x && x <= one.x + one.w && y >= one.y && y <= one.y + one.h);
    // What stands in a joined cell is written once, in its first cell.
    if (span) {
      const first = (list: ReadonlyArray<readonly [number, number]>, from: number, size: number) => list.findIndex(([a, b]) => (a + b) / 2 > from && (a + b) / 2 < from + size);
      const r = first(rows, span.y, span.h), c = first(columns, span.x, span.w);
      if (r >= 0) row = r;
      if (c >= 0) column = c;
    }
    cells[row]![column]!.push(word);
  }
  // Pieces of one word that the file holds apart (spread letters) touch each other, and are written together.
  const write = (list: Word[]) => list.sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) * 0.6 ? a.y - b.y : a.x - b.x)).reduce((text, word, i) => {
    const before = list[i - 1];
    const touches = before && Math.abs(before.y - word.y) < 1 && Math.abs(before.size - word.size) < 0.5 && word.x - before.x - before.w < word.size * 0.12 && !/\s$/.test(before.text) && !/^\s/.test(word.text);
    return `${text}${touches || !text ? '' : ' '}${word.text.trim()}`;
  }, '').trim();
  const grid = cells.flatMap(apart).map((row) => row.map(write)).filter((row) => row.some(Boolean));
  const used = columns.map((_, i) => grid.some((row) => row[i]));
  return grid.map((row) => row.filter((_, i) => used[i]));
}

const figures = (rows: string[][]) => { const filled = rows.flat().filter(Boolean); return filled.filter((cell) => /^[\s$€£¥₹(+−-]*\d[\d.,\s%)]*$/.test(cell)).length > filled.length * 0.35; };
/** A drawing of boxes in a grid has a row of one letter over and over; a table does not. */
const drawn = (rows: string[][]) => rows.some((row) => {
  const letters = row.filter((cell) => /^\p{L}$/u.test(cell));
  return letters.length >= 5 && new Set(letters).size === 1;
});

/** Columns of running text read side by side can look like a table: long cells with hardly any figures. */
export function isProse(rows: string[][]): boolean {
  const lengths = rows.flat().filter(Boolean).map((cell) => cell.length), all = lengths.reduce((sum, one) => sum + one, 0);
  return !figures(rows) && (all / lengths.length > 70 || lengths.filter((one) => one > 150).reduce((sum, one) => sum + one, 0) > all * 0.35);
}
export { drawn, figures };

/**
 * The pages worth a model's look: where the words already line up as a table, where one is named, or with many figures.
 * A short document and a scan are looked at whole.
 */
export function tablePages<Page extends PageWords>(words: readonly Page[], hinted: ReadonlySet<number>, most: number): Page[] {
  if (words.length <= 3) return [...words];
  return words.filter((page) => hinted.has(page.number) || page.words.filter((word) => /\d/.test(word.text)).length >= 20 || /\btable\s*[\dIVX]/i.test(page.words.map((word) => word.text).join(' '))).slice(0, most);
}

/** The tables of the given pages, as the models see them. */
export async function trainedTables(pages: readonly PageWords[], paint: Paint, onProgress?: (text: string) => void, ask: Ask = askLocal): Promise<Table[]> {
  const out: Table[] = [];
  for (const [index, page] of pages.entries()) {
    onProgress?.(`Looking for tables on page ${page.number} (${index + 1} of ${pages.length})…`);
    const image = await pictureOf((await paint(page.number, 150)).bytes);
    const found = (await ask('tables', { image, sure: 0.6 }, { onProgress })).sort((a, b) => a.region[1] - b.region[1]);
    for (const table of found) {
      const { picture, at } = cut(image, table.region, 0.015);
      const inside = await ask('cells', { image: picture, sure: 0.5 }, { onProgress });
      const rows = gridOf(inside, page.words.filter((word) => !word.note), { x: at[0] * page.width, y: at[1] * page.height, w: at[2] * page.width, h: at[3] * page.height });
      if (rows.length < 2 || (rows[0]?.length ?? 0) < 2 || isProse(rows) || drawn(rows)) continue;
      const before = out.at(-1);
      // A table that goes on over the page and names its columns again is one table.
      if (before && before.pages.at(-1) === page.number - 1 && table === found[0] && before.rows[0]!.join('\u0000') === rows[0]!.join('\u0000')) { before.rows.push(...rows.slice(1)); before.pages.push(page.number); } else out.push({ rows, pages: [page.number] });
    }
  }
  return out;
}

/** Of two boxes over the same ground the surer one is kept, so a formula is not written twice. */
export function apartOnly<Box extends { sure: number; region: Area }>(found: readonly Box[]): Box[] {
  const kept: Box[] = [];
  for (const one of [...found].sort((a, b) => b.sure - a.sure)) {
    const [x, y, w, h] = one.region;
    if (!kept.some(({ region: [a, b, c, d] }) => Math.max(0, Math.min(x + w, a + c) - Math.max(x, a)) * Math.max(0, Math.min(y + h, b + d) - Math.max(y, b)) > 0.6 * Math.min(w * h, c * d))) kept.push(one);
  }
  return kept.sort((a, b) => a.region[1] - b.region[1] || a.region[0] - b.region[0]);
}
/** The number printed beside an equation becomes its tag, without the space in front of it. */
export const tagged = (latex: string) => latex.replace(/(?:\s*\\q?quad)+\s*\(\s*(\d+(?:\s*\.\s*\d+)?)\s*\)\s*$/, (_, number: string) => ` \\tag{${number.replace(/\s/g, '')}}`);

/** The formulas set apart on the given pages, as LaTeX. */
export async function trainedFormulas(pages: ReadonlyArray<{ number: number }>, paint: Paint, onProgress?: (text: string) => void, ask: Ask = askLocal): Promise<Formula[]> {
  const out: Formula[] = [];
  for (const [index, page] of pages.entries()) {
    onProgress?.(`Looking for formulas on page ${page.number} (${index + 1} of ${pages.length})…`);
    const image = await pictureOf((await paint(page.number, 200)).bytes);
    const found = apartOnly((await ask('layout', { image }, { onProgress })).filter((one) => one.name === 'formula'));
    for (const one of found) {
      const { latex, sure, whole } = await ask('formula', { image: cut(image, one.region, 0.004).picture }, { onProgress });
      if (latex) out.push({ page: page.number, latex: tagged(latex), sure: whole ? sure : 0, region: one.region });
    }
  }
  return out;
}

export function texOf(formulas: readonly Formula[]): string {
  return formulas.map((one) => `% Page ${one.page}${one.sure < 0.2 ? ' — check this one against the page' : ''}\n\\[\n${one.latex}\n\\]`).join('\n\n') + '\n';
}
