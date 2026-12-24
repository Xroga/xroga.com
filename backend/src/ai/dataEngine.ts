/**
 * The helper process that holds a reader's attached data files as tables and answers read-only SQL about them.
 *
 * It is a process of its own so that a query or file that runs away can be ended without touching the server. It gets
 * no environment, so it holds no key, and only the files of one request. The ideas come from the Batch 2 sources, the
 * code is Xroga's: every value decides a column's type (DuckDB samples), only a single reading statement is run
 * (ClickHouse's read-only tool), and what looks wrong in the data is said beside it (dbt's column tests).
 */
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';

export interface DataFile { name: string; kind: DataKind; gzip?: boolean; bytes: Uint8Array }
export type DataKind = 'csv' | 'xlsx' | 'json';
export interface DataColumn {
  name: string; original: string; type: 'INTEGER' | 'REAL' | 'TEXT' | 'DATE' | 'TIMESTAMP';
  empty: number; distinct: number; min?: string; max?: string; samples: string[]; notes: string[];
}
export interface DataTable { name: string; file: string; sheet?: string; rows: number; columns: DataColumn[]; notes: string[]; first: string[][]; csv: string }
export interface DataResult { columns: string[]; rows: Array<Array<string | number | null>>; more: boolean }

/** Unpacked, one file may be this large. The API server has 1 GB for everything it does; 2.1 million values took 0.4 GB. */
const MOST_BYTES = 60 * 1024 * 1024;
const MOST_CELLS = 2_500_000;
const RESULT_ROWS = 200;
/** What of a table is also given as plain rows, for steps that cannot calculate. */
export const CSV_CHARS = 400_000;

type Cell = string | number | null;

const DELIMITERS = [',', ';', '\t', '|'] as const;

/** Rows of a delimited file: quotes may hold delimiters, line breaks and doubled quotes. */
export function readDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], at = 0;
  const length = text.length;
  while (at < length) {
    let value: string;
    if (text[at] === '"') {
      let part = '';
      at += 1;
      for (;;) {
        const end = text.indexOf('"', at);
        if (end < 0) { part += text.slice(at); at = length; break; }
        part += text.slice(at, end);
        at = end + 1;
        if (text[at] !== '"') break;
        part += '"';
        at += 1;
      }
      value = part;
      while (at < length && text[at] !== delimiter && text[at] !== '\n' && text[at] !== '\r') value += text[at++];
    } else {
      const start = at;
      while (at < length && text[at] !== delimiter && text[at] !== '\n' && text[at] !== '\r') at += 1;
      value = text.slice(start, at);
    }
    row.push(value);
    if (text[at] === delimiter) { at += 1; if (at === length) row.push(''); continue; }
    if (text[at] === '\r') at += 1;
    if (text[at] === '\n') at += 1;
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  }
  if (row.length) rows.push(row);
  return rows;
}

/** The delimiter that splits the first lines into the same, largest number of columns. */
export function sniffDelimiter(text: string): string {
  const told = /^\uFEFF?sep=(.)\r?\n/i.exec(text)?.[1];
  if (told) return told;
  const start = text.slice(0, 64_000);
  let best = ',', score = 0;
  for (const delimiter of DELIMITERS) {
    const rows = readDelimited(start, delimiter).slice(0, 60);
    if (rows.length > 1 && start.length === 64_000) rows.pop();
    const counts = new Map<number, number>();
    for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
    const [width = 1, times = 0] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [];
    const value = width > 1 ? (times / Math.max(1, rows.length)) * 1_000 + width : 0;
    if (value > score) { best = delimiter; score = value; }
  }
  return best;
}

const MISSING = /^(?:|-+|n\/?a|null|none|nan|nil|#n\/a|#ref!|#value!|#div\/0!|#name\?|#num!|\?)$/i;
const PLAIN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const MONEY = /[$€£¥₹₨₽₺₩₪฿₫]|\b(?:usd|eur|gbp|inr|pkr|aed|sar|rs\.?)\b/gi;

type NumberStyle = 'plain' | 'comma-thousands' | 'comma-decimal';
/** A written number without its currency, percent sign or brackets; the style says what its commas and points mean. */
function numberFrom(raw: string, style: NumberStyle): number | undefined {
  // Most values are written plainly; the rest of the work is only for those that are not.
  if (style !== 'comma-decimal' && PLAIN.test(raw)) { const value = Number(raw); return Number.isFinite(value) ? value : undefined; }
  let text = raw.trim().replace(MONEY, '').trim();
  const negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1).trim();
  const percent = text.endsWith('%');
  if (percent) text = text.slice(0, -1).trim();
  text = text.replace(/[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, '').replace(/\u2212/g, '-');
  if (style === 'comma-thousands') {
    if (text.includes(',') && !/^[+-]?\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?$/.test(text)) return undefined;
    text = text.replace(/,/g, '');
  } else if (style === 'comma-decimal') {
    if (!/^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(text)) return undefined;
    text = text.replace(/\./g, '').replace(',', '.');
  }
  if (!PLAIN.test(text)) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value)) return undefined;
  return negative ? -value : value;
}

const two = (value: number) => String(value).padStart(2, '0');
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const real = (year: number, month: number, day: number) => month >= 1 && month <= 12 && day >= 1
  && day <= (month === 2 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : DAYS[month - 1]!);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
type DateOrder = 'ymd' | 'dmy' | 'mdy' | 'named';
function dateFrom(raw: string, order: DateOrder): string | undefined {
  const [, day = '', time = ''] = /^(.*?)(?:[T ,]+(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?: ?[ap]m)?(?:Z|[+-]\d{2}:?\d{2})?))?$/i.exec(raw.trim()) ?? [];
  let year = 0, month = 0, date = 0;
  if (order === 'named') {
    const found = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(day) ?? /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(day);
    if (!found) return undefined;
    const first = /^\d/.test(found[1]!);
    month = MONTHS.indexOf((first ? found[2]! : found[1]!).slice(0, 3).toLowerCase()) + 1;
    date = Number(first ? found[1] : found[2]); year = Number(found[3]);
  } else {
    const found = order === 'ymd' ? /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(day) : /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(day);
    if (!found) return undefined;
    const [a, b, c] = [Number(found[1]), Number(found[3]), Number(found[4])];
    [year, month, date] = order === 'ymd' ? [a, b, c] : order === 'dmy' ? [c, b, a] : [c, a, b];
  }
  if (!real(year, month, date)) return undefined;
  const stamp = `${year}-${two(month)}-${two(date)}`;
  if (!time) return stamp;
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?: ?([ap])m)?/i.exec(time)!;
  const hour = clock[4] ? Number(clock[1]) % 12 + (/p/i.test(clock[4]) ? 12 : 0) : Number(clock[1]);
  return hour > 23 || Number(clock[2]) > 59 ? undefined : `${stamp} ${two(hour)}:${clock[2]}:${clock[3] ?? '00'}`;
}

interface Typed { type: DataColumn['type']; values: Cell[]; notes: string[] }

/** Every value turned, or undefined as soon as one of them does not fit. */
function turnAll(raw: readonly Cell[], missing: (value: Cell) => boolean, turn: (value: string | number) => Cell | undefined): Cell[] | undefined {
  const out = new Array<Cell>(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    const value = raw[i]!;
    if (missing(value)) { out[i] = null; continue; }
    const turned = turn(value as string | number);
    if (turned === undefined) return undefined;
    out[i] = turned;
  }
  return out;
}
const isMissing = (value: Cell) => value === null || (typeof value === 'string' && value.length < 9 && MISSING.test(value.trim()));

/** The type every value of the column agrees on. Anything unsure stays text, and the reader is told why. */
export function typeColumn(raw: readonly Cell[]): Typed {
  const text = (note?: string): Typed => ({ type: 'TEXT', notes: note ? [note] : [], values: raw.map((value) => (value === null || value === '' ? null : String(value))) });
  const first = raw.find((value) => !isMissing(value));
  if (first === undefined) return text();
  const done = (type: DataColumn['type'], values: Cell[], ...notes: Array<string | false>): Typed => {
    const marked = raw.reduce<number>((sum, value, i) => sum + (values[i] === null && typeof value === 'string' && value.trim() ? 1 : 0), 0);
    return { type, values, notes: [marked && `${marked} written as N/A, "-" or an error are read as empty`, ...notes].filter((note): note is string => Boolean(note)) };
  };
  for (const style of ['plain', 'comma-thousands', 'comma-decimal'] as const) {
    const units = new Set<string>();
    let whole = true, percent = 0, count = 0, code = false;
    const values = turnAll(raw, isMissing, (value) => {
      count += 1;
      let number: number | undefined;
      if (typeof value === 'number') number = value;
      else {
        // A number with leading zeros, or longer than a number can hold exactly, is a code: 00123, phone and card numbers.
        if (/^\s*(?:[+-]?0\d+|\+\d{7,}|\d{16,})\s*$/.test(value)) { code = true; return undefined; }
        number = numberFrom(value, style);
        if (number !== undefined && !/^[\d.+-]*$/.test(value)) {
          for (const unit of value.match(MONEY) ?? []) units.add(unit.toUpperCase());
          if (value.includes('%')) percent += 1;
        }
      }
      if (number !== undefined && !Number.isSafeInteger(number)) whole = false;
      return number;
    });
    if (code) return text();
    if (!values) continue;
    // Adding dollars to euros, or percents to plain numbers, would give a wrong total without a warning.
    if (units.size > 1) return text(`amounts in several currencies (${[...units].slice(0, 6).join(', ')}), kept as text`);
    if (percent && percent !== count) return text('some values are percentages and some are not, kept as text');
    return done(whole ? 'INTEGER' : 'REAL', values, units.size > 0 && `amounts in ${[...units][0]}`, percent > 0 && 'percentages: 12% is stored as 12',
      style === 'comma-decimal' ? 'a comma was read as the decimal point' : style === 'comma-thousands' && 'a comma was read as the thousands mark');
  }
  if (typeof first === 'string') {
    const read = (order: DateOrder) => turnAll(raw, isMissing, (value) => (typeof value === 'string' ? dateFrom(value, order) : undefined));
    const fits = (['ymd', 'dmy', 'mdy', 'named'] as const).flatMap((order) => { const values = dateFrom(first, order) === undefined ? undefined : read(order); return values ? [{ order, values }] : []; });
    if (fits.length > 1) return text(`dates such as ${first} could be day/month or month/day; no value settles which, so they are kept as text`);
    if (fits[0]) {
      const { order, values } = fits[0];
      return done(values.some((value) => value !== null && String(value).length > 10) ? 'TIMESTAMP' : 'DATE', values,
        order === 'dmy' ? 'written day first, stored as YYYY-MM-DD' : order === 'mdy' && 'written month first, stored as YYYY-MM-DD');
    }
  }
  let numeric = 0, other: string | undefined, present = 0;
  for (const value of raw) {
    if (isMissing(value)) continue;
    present += 1;
    if (typeof value === 'number' || numberFrom(value as string, 'comma-thousands') !== undefined) numeric += 1; else other ??= value as string;
    // Words from the start to here: not a column of numbers with a few exceptions.
    if (present === 1_000 && numeric === 0) break;
  }
  return text(numeric > present / 2 && other !== undefined ? `${numeric} of ${present} values are numbers, the rest are not, such as "${other.slice(0, 40)}"; kept as text, so CAST and leave those out when calculating` : undefined);
}

/** What a column holds, counted once: how many differ, the smallest and largest, and the most frequent. */
function countColumn(type: DataColumn['type'], values: readonly Cell[]): Pick<DataColumn, 'empty' | 'distinct' | 'min' | 'max' | 'samples'> {
  const seen = new Map<string | number, number>();
  let empty = 0;
  for (const value of values) if (value === null) empty += 1; else seen.set(value, (seen.get(value) ?? 0) + 1);
  const show = seen.size <= 12 ? 12 : 4;
  const most: Array<[string | number, number]> = [];
  let low: string | number | undefined, high: string | number | undefined;
  for (const entry of seen) {
    if (type !== 'TEXT') { if (low === undefined || entry[0] < low) low = entry[0]; if (high === undefined || entry[0] > high) high = entry[0]; }
    if (most.length === show && entry[1] <= most[show - 1]![1]) continue;
    let at = most.length;
    while (at > 0 && most[at - 1]![1] < entry[1]) at -= 1;
    most.splice(at, 0, entry);
    most.length = Math.min(most.length, show);
  }
  return { empty, distinct: seen.size, samples: most.map(([value]) => String(value).slice(0, 60)), ...(low === undefined ? {} : { min: String(low), max: String(high) }) };
}

/** A name SQL can use without quoting. Letters of any script stay. */
function plainName(value: string, taken: Set<string>, fallback: string): string {
  let base = value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || fallback;
  if (/^\d/.test(base) || RESERVED.has(base)) base = `_${base}`;
  let name = base;
  for (let n = 2; taken.has(name); n += 1) name = `${base}_${n}`;
  taken.add(name);
  return name;
}
const RESERVED = new Set(('abort action add after all alter always analyze and as asc attach autoincrement before begin between by cascade case cast check collate column commit conflict constraint create cross current current_date current_time current_timestamp database default deferrable deferred delete desc detach distinct do drop each else end escape except exclude exclusive exists explain fail filter first following for foreign from full generated glob group groups having if ignore immediate in index indexed initially inner insert instead intersect into is isnull join key last left like limit match materialized natural no not nothing notnull null nulls of offset on or order others outer over partition plan pragma preceding primary query raise range recursive references regexp reindex release rename replace restrict returning right rollback row rows savepoint select set table temp temporary then ties to transaction trigger unbounded union unique update using vacuum values view virtual when where window with without').split(' '));

const shown = (value: Cell) => (value === null ? '' : String(value));
const csvCell = (value: Cell) => { const text = shown(value); return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
const id = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** The row that names the columns: titles and empty lines above it, common in spreadsheets, are left out. */
export function findHeader(grid: ReadonlyArray<readonly Cell[]>): { header: number; named: boolean } {
  const filled = (row: readonly Cell[]) => row.filter((value) => value !== null && String(value).trim() !== '').length;
  const widest = Math.max(1, ...grid.slice(0, 50).map(filled));
  let start = grid.slice(0, 50).findIndex((row) => filled(row) >= Math.max(1, Math.ceil(widest * 0.6)));
  if (start < 0) start = 0;
  const row = grid[start] ?? [];
  const isWord = (value: Cell) => typeof value === 'string' && value.trim() !== '' && numberFrom(value, 'comma-thousands') === undefined
    && !(['ymd', 'dmy', 'mdy'] as const).some((order) => dateFrom(value, order) !== undefined);
  const named = row.some(isWord) && row.every((value, index) => value === null || String(value).trim() === '' || isWord(value) || (/^(19|20)\d{2}$/.test(String(value)) && index > 0));
  return { header: start, named };
}

const MEASURES = {
  median: (values: number[]) => { const sorted = values.sort((a, b) => a - b), half = sorted.length >> 1; return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2; },
  stddev: (values: number[]) => { const mean = values.reduce((sum, value) => sum + value, 0) / values.length; return values.length < 2 ? null : Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)); },
};

export class DataEngine {
  private readonly db = new DatabaseSync(':memory:');
  private readonly names = new Set<string>();
  private cells = 0;
  readonly tables: DataTable[] = [];

  constructor() {
    this.db.exec('PRAGMA journal_mode = OFF; PRAGMA temp_store = MEMORY');
    for (const [name, measure] of Object.entries(MEASURES)) {
      this.db.aggregate(name, { start: () => [] as number[], step: (all: number[], value: unknown) => { if (typeof value === 'number') all.push(value); return all; }, result: (all: number[]) => (all.length ? measure(all) : null) } as never);
    }
    this.db.aggregate('percentile', { start: () => ({ all: [] as number[], at: 50 }), step: (state: { all: number[]; at: number }, value: unknown, at: unknown) => { if (typeof value === 'number') state.all.push(value); state.at = Number(at); return state; },
      result: ({ all, at }: { all: number[]; at: number }) => { if (!all.length || !(at >= 0 && at <= 100)) return null; all.sort((a, b) => a - b); const place = (all.length - 1) * at / 100, low = Math.floor(place); return all[low]! + (all[Math.min(low + 1, all.length - 1)]! - all[low]!) * (place - low); } } as never);
    this.db.aggregate('corr', { start: () => [] as Array<[number, number]>, step: (all: Array<[number, number]>, x: unknown, y: unknown) => { if (typeof x === 'number' && typeof y === 'number') all.push([x, y]); return all; },
      result: (all: Array<[number, number]>) => { const n = all.length; if (n < 2) return null; const mx = all.reduce((s, p) => s + p[0], 0) / n, my = all.reduce((s, p) => s + p[1], 0) / n; let xy = 0, xx = 0, yy = 0; for (const [x, y] of all) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; } return xx && yy ? xy / Math.sqrt(xx * yy) : null; } } as never);
  }

  async load(file: DataFile): Promise<void> {
    const bytes = file.gzip ? gunzipSync(file.bytes, { maxOutputLength: MOST_BYTES }) : Buffer.from(file.bytes);
    if (bytes.length > MOST_BYTES) throw new Error('This file is too large to calculate from.');
    if (file.kind === 'xlsx') {
      const { default: ExcelJS } = await import('exceljs');
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes as never);
      for (const sheet of book.worksheets) {
        const grid: Cell[][] = [];
        sheet.eachRow({ includeEmpty: false }, (row) => {
          const cells: Cell[] = [];
          for (let column = 1; column <= sheet.columnCount; column += 1) cells.push(excelCell(row.getCell(column).value));
          grid.push(cells);
        });
        if (grid.length) this.add(grid, file.name, sheet.name);
      }
    } else {
      const text = decode(bytes);
      if (file.kind === 'json') for (const { grid, part } of jsonGrids(text)) this.add(grid, file.name, part);
      else this.add(readDelimited(text.replace(/^\uFEFF?sep=.\r?\n/i, '').replace(/^\uFEFF/, ''), sniffDelimiter(text)), file.name);
    }
  }

  private add(grid: Cell[][], file: string, sheet?: string): void {
    const { header, named } = findHeader(grid);
    const width = grid.reduce((most, row) => Math.max(most, row.length), 0);
    const heads = named ? grid[header]! : [];
    const rows = grid.slice(named ? header + 1 : header).filter((row) => row.some((value) => value !== null && String(value).trim() !== ''));
    this.cells += rows.length * width;
    if (this.cells > MOST_CELLS) throw new Error('These files hold too many values to calculate from.');
    if (!width || !rows.length || width > 1_000) return;
    const taken = new Set<string>();
    const used = Array.from({ length: width }, (_, index) => index).filter((index) => heads[index] != null && String(heads[index]).trim() || rows.some((row) => row[index] != null && String(row[index]).trim() !== ''));
    const name = plainName(sheet && !/^sheet ?1$/i.test(sheet) ? sheet : file.replace(/\.[^.]+$/, ''), this.names, 'data');
    const typed = used.map((index) => ({ original: String(heads[index] ?? '').trim(), column: plainName(String(heads[index] ?? ''), taken, `column_${index + 1}`), ...typeColumn(rows.map((row) => row[index] ?? null)) }));
    this.db.exec(`CREATE TABLE ${id(name)} (${typed.map((column) => `${id(column.column)} ${column.type === 'INTEGER' || column.type === 'REAL' ? column.type : 'TEXT'}`).join(', ')})`);
    const insert = this.db.prepare(`INSERT INTO ${id(name)} VALUES (${typed.map(() => '?').join(', ')})`);
    const cells = new Array<Cell>(typed.length);
    this.db.exec('BEGIN');
    for (let row = 0; row < rows.length; row += 1) {
      for (let column = 0; column < typed.length; column += 1) cells[column] = typed[column]!.values[row]!;
      insert.run(...cells);
    }
    this.db.exec('COMMIT');
    const columns = typed.map((column): DataColumn => ({ name: column.column, original: column.original, type: column.type, notes: column.notes, ...countColumn(column.type, column.values) }));
    const notes: string[] = [];
    if (!named) notes.push('the file has no row of column names');
    if (named && header > 0) notes.push(`${header} line${header === 1 ? '' : 's'} above the column names ${header === 1 ? 'was' : 'were'} left out: ${grid.slice(0, header).map((row) => row.map(shown).join(' ').trim()).filter(Boolean).join(' / ').slice(0, 200)}`);
    const list = columns.map((column) => id(column.name)).join(', ');
    // A column in which every row differs already rules repeats out.
    const repeated = columns.some((column) => column.distinct === rows.length) ? 0 : rows.length - (this.db.prepare(`SELECT count(*) AS n FROM (SELECT DISTINCT ${list} FROM ${id(name)})`).get() as { n: number }).n;
    if (repeated) notes.push(`${repeated} row${repeated === 1 ? ' is an exact repeat' : 's are exact repeats'} of another`);
    const key = columns.find((column) => /(^|_)(id|key|no|number|code|sku)$/.test(column.name) && column.distinct > 1 && column.distinct + column.empty < rows.length && column.distinct > (rows.length - column.empty) * 0.9);
    if (key) notes.push(`${key.name} looks like an identifier but repeats in ${rows.length - key.empty - key.distinct} row${rows.length - key.empty - key.distinct === 1 ? '' : 's'}`);
    const last = rows.at(-1)!;
    if (rows.length > 2 && last.some((value) => typeof value === 'string' && /^\s*(grand )?(total|sum|totals|subtotal|gesamt|jumlah)\b/i.test(value))) notes.push('the last row looks like a total; leave it out of sums and counts');
    let csv = columns.map((column) => csvCell(column.original || column.name)).join(',');
    for (const row of rows) { if (csv.length > CSV_CHARS) break; csv += '\n' + used.map((index) => csvCell(row[index] ?? null)).join(','); }
    this.tables.push({ name, file, ...(sheet ? { sheet } : {}), rows: rows.length, columns, notes, csv,
      first: (this.db.prepare(`SELECT * FROM ${id(name)} LIMIT 5`).all() as Array<Record<string, Cell>>).map((row) => columns.map((column) => shown(row[column.name]!).slice(0, 80))) });
  }

  /** From here on nothing can change the tables. */
  seal(): void { this.db.exec('PRAGMA query_only = ON'); }

  /** Every row of one table, or undefined when it holds more than `most` characters. */
  rows(name: string, most: number): DataResult['rows'] | undefined {
    if (!this.names.has(name)) return undefined;
    const statement = this.db.prepare(`SELECT * FROM ${id(name)}`);
    (statement as unknown as { setReturnArrays(on: boolean): void }).setReturnArrays(true);
    const rows: DataResult['rows'] = [];
    let size = 0;
    for (const row of statement.iterate() as unknown as Iterable<Array<string | number | null>>) {
      for (const value of row) size += typeof value === 'string' ? value.length + 3 : 6;
      if (size > most) return undefined;
      rows.push([...row]);
    }
    return rows;
  }

  /** The different texts a reading query finds, or undefined when there are more than `most`. */
  texts(sql: string, most: number): string[] | undefined {
    const statement = this.db.prepare(readingStatement(sql));
    (statement as unknown as { setReturnArrays(on: boolean): void }).setReturnArrays(true);
    const found = new Set<string>();
    for (const row of statement.iterate() as unknown as Iterable<unknown[]>) {
      if (row.length !== 1) throw new Error('The query must give one column: the text to read.');
      if (row[0] !== null && String(row[0]).trim()) found.add(String(row[0]));
      if (found.size > most) return undefined;
    }
    return [...found];
  }

  /** A table of the labels given to texts, for later queries to join on. */
  label(name: string, pairs: ReadonlyArray<readonly [string, string]>): string {
    const table = plainName(name, this.names, 'labels');
    this.db.exec('PRAGMA query_only = OFF');
    try {
      this.db.exec(`CREATE TABLE ${id(table)} (value TEXT PRIMARY KEY, label TEXT)`);
      const insert = this.db.prepare(`INSERT INTO ${id(table)} VALUES (?, ?)`);
      this.db.exec('BEGIN');
      for (const [value, label] of pairs) insert.run(value, label);
      this.db.exec('COMMIT');
    } finally { this.seal(); }
    return table;
  }

  query(sql: string): DataResult {
    const statement = this.db.prepare(readingStatement(sql));
    const columns = (statement as unknown as { columns(): Array<{ name: string }> }).columns().map((column) => column.name);
    (statement as unknown as { setReturnArrays(on: boolean): void }).setReturnArrays(true);
    const rows: DataResult['rows'] = [];
    let more = false;
    for (const row of statement.iterate() as unknown as Iterable<unknown[]>) {
      if (rows.length >= RESULT_ROWS) { more = true; break; }
      rows.push(row.map((value) => value === null || typeof value === 'number' ? value : typeof value === 'bigint' ? Number(value) : value instanceof Uint8Array ? '(binary)' : String(value).slice(0, 2_000)));
    }
    return { columns, rows, more };
  }
}

/**
 * The one statement to run, when it only reads. ATTACH, VACUUM INTO and PRAGMA could reach files or settings, so a
 * statement must begin as a read; `query_only` refuses a write hidden behind WITH.
 */
export function readingStatement(sql: string): string {
  const text = sql.trim().replace(/[;\s]+$/, '');
  // Quoted text and comments say nothing about what a statement does.
  const bare = text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (part) => (/^(?:--|\/\*)/.test(part) ? ' ' : 'x'));
  if (bare.includes(';')) throw new Error('Write one statement in each query.');
  if (!/^\s*(?:\(\s*)*(?:select|with|values)\b/i.test(bare)) throw new Error('Only a reading query is allowed: begin with SELECT or WITH.');
  return text;
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  // Spreadsheets on older Windows save CSV in the local code page, which is not valid UTF-8.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function excelCell(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Date) { const stamp = value.toISOString(); return stamp.endsWith('T00:00:00.000Z') ? stamp.slice(0, 10) : stamp.slice(0, 19).replace('T', ' '); }
  const cell = value as { result?: unknown; richText?: Array<{ text: string }>; text?: unknown; error?: string; formula?: string; sharedFormula?: string };
  if (cell.richText) return cell.richText.map((part) => part.text).join('');
  if ('formula' in cell || 'sharedFormula' in cell) return cell.result === undefined ? null : excelCell(cell.result);
  if (cell.error) return cell.error;
  return cell.text === undefined ? null : excelCell(cell.text);
}

const flat = (value: unknown): Cell => (value === null || value === undefined ? null : typeof value === 'number' || typeof value === 'string' ? value : typeof value === 'boolean' ? String(value) : JSON.stringify(value));
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Lists of records, at the top or directly under a name. One level of nesting becomes columns such as address_city. */
function jsonGrids(text: string): Array<{ grid: Cell[][]; part?: string }> {
  let value: unknown;
  try { value = JSON.parse(text); } catch { value = text.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line) as unknown); }
  const lists: Array<[string | undefined, unknown]> = Array.isArray(value) ? [[undefined, value]] : isRecord(value) ? Object.entries(value) : [];
  return lists.flatMap(([part, list]) => {
    if (!Array.isArray(list) || !list.length || !list.every(isRecord)) return [];
    const heads = new Map<string, number>();
    const rows = (list as Array<Record<string, unknown>>).map((record) => {
      const row: Cell[] = [];
      const put = (name: string, cell: unknown) => { if (!heads.has(name)) heads.set(name, heads.size); row[heads.get(name)!] = flat(cell); };
      for (const [name, cell] of Object.entries(record)) if (isRecord(cell)) for (const [inner, deep] of Object.entries(cell)) put(`${name}_${inner}`, deep); else put(name, cell);
      return row;
    });
    return [{ grid: [[...heads.keys()].map((head) => (/^\d/.test(head) ? `_${head}` : head)), ...rows.map((row) => Array.from({ length: heads.size }, (_, index) => row[index] ?? null))], ...(part ? { part } : {}) }];
  });
}

/** Runs when this file is started as the helper process. */
if (process.argv[2] === 'xroga-data-engine' && process.send) {
  const engine = new DataEngine();
  process.once('disconnect', () => process.exit(0));
  process.on('message', async (message: { id: number; files?: DataFile[]; sql?: string; table?: string; most?: number; texts?: string; label?: string; pairs?: Array<[string, string]> }) => {
    try {
      if (message.files) {
        const unread: Array<{ name: string; reason: string }> = [];
        for (const file of message.files) await engine.load(file).catch((error: Error) => unread.push({ name: file.name, reason: String(error?.message ?? error).slice(0, 200) }));
        engine.seal();
        process.send!({ id: message.id, tables: engine.tables, unread });
      } else if (message.texts !== undefined) process.send!({ id: message.id, texts: engine.texts(message.texts, message.most ?? 0) });
      else if (message.label !== undefined) process.send!({ id: message.id, table: engine.label(message.label, message.pairs ?? []) });
      else if (message.table !== undefined) process.send!({ id: message.id, rows: engine.rows(message.table, message.most ?? 0) });
      else process.send!({ id: message.id, result: engine.query(message.sql ?? '') });
    } catch (error) { process.send!({ id: message.id, error: String((error as Error)?.message ?? error).slice(0, 400) }); }
  });
}
