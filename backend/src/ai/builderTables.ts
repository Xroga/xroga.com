/**
 * A spreadsheet or data file attached to a build, as a ready module of the app: every row goes in, and the model writes
 * none of them. It reads what the table holds, imports the module, and the file is added to its reply. The browser keeps
 * the rows out of every later request (only the first line is sent), so they are never paid for or rewritten.
 */
import type { DataResult, DataTable } from './dataEngine.js';
import type { DataSession } from './dataFiles.js';
import { coverPersonal, personalColumns } from './personalData.js';

/** Every place a build is saved or published accepts files up to 400,000 characters. */
const MOST_CHARS = 390_000;
export const TABLE_FILE = /(?:^|\/)xroga-table-[a-z0-9_-]+\.js$/;

export interface BuilderTable { name: string; file: string; note: string; code?: string }

const moduleName = (table: DataTable, index: number) => `xroga-table-${table.name.replace(/[^a-z0-9_]+/g, '').replace(/^_+/, '') || `data${index + 1}`}`;
/** Text inside a script on a page must not end it. */
const script = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** The rows column by column; a value that repeats is written once and pointed at. */
export function tableCode(table: DataTable, rows: DataResult['rows']): string {
  const columns = table.columns.map((column, index) => {
    const values = rows.map((row) => row[index] ?? null), known = new Map<unknown, number>();
    const at = values.map((value) => { if (!known.has(value)) known.set(value, known.size); return known.get(value)!; });
    return known.size < values.length / 2 && typeof values.find((value) => value !== null) === 'string' ? { of: [...known.keys()], at } : { of: values };
  });
  const kinds = table.columns.map((column) => `${column.name} ${column.type.toLowerCase()}`).join(', ');
  return `// Table ${script(table.file)}: ${rows.length} rows (${kinds}). Written by Xroga and kept whole: import { rows, columns } from it, and never rewrite it.\n`
    + `const columns = ${script(table.columns.map((column) => column.name))};\nconst packed = ${script(columns)};\n`
    + `const rows = Array.from({ length: ${rows.length} }, (_, row) => Object.fromEntries(columns.map((name, i) => [name, packed[i].at ? packed[i].of[packed[i].at[row]] : packed[i].of[row]])));\n`;
}

/** Reads each table whole, as far as an app can carry it. */
export async function builderTables(session: DataSession, secret: (text: string) => boolean): Promise<BuilderTable[]> {
  const out: BuilderTable[] = [];
  for (const [index, table] of session.tables.entries()) {
    const name = moduleName(table, index), file = `${name}.js`;
    const rows = await session.rows(table.name, MOST_CHARS * 4).catch(() => undefined);
    // An app that is published is open to everyone, so a card or identity number never goes into it whole.
    const personal = rows ? personalColumns(table.columns.map((column) => column.name), rows) : [], covered = personal.filter((item) => item.grave);
    const code = rows && tableCode(table, coverPersonal(rows, personal) as DataResult['rows']);
    const said = (list: typeof personal) => list.map((item) => `${item.name} (${item.what})`).join(', ');
    const care = !personal.length ? '' : ` ${table.file} holds personal data: ${said(personal)}.${covered.length ? ` In the rows of the app ${said(covered)} ${covered.length === 1 ? 'shows' : 'show'} only the last four characters, because anyone who can open the published app could read them; say so in your answer.` : ''} Show only what the request needs of it, and in your answer say plainly which of these columns become readable by anyone with the published app, and that a sign-in with a database is the way to keep them private.`;
    if (code && secret(code)) continue;
    out.push(code && code.length <= MOST_CHARS
      ? { name, file, code, note: `All ${table.rows} rows of ${table.file}${table.sheet ? ` (sheet ${table.sheet})` : ''} are ready for the app. In a module: import { rows, columns } from './${name}.js' (the path from the file that imports it). In a plain page: <script src="${file}"></script> before your script, then window.xrogaTables["${name.slice(12)}"].rows. rows is a list of objects with the column names described (dates are text as YYYY-MM-DD, empty is null). Calculate every figure in the app from rows. Never type rows or totals by hand, and do not write that file: it is added for you.${care}` }
      : { name, file, note: `${table.file} has ${table.rows} rows, too many to carry inside the app. Never ship only the rows shown as if they were all. Build the app so the person opens the file in it (a file button and drag and drop, reading the CSV with xroga-data), and say so.` });
  }
  if (out.some((table) => table.code)) out[0]!.note += '\nThe rows become part of the app, so in your answer say that anyone who can open the published app can read them.';
  return out;
}

/** The reply with each table module its files ask for, placed where they look for it. */
export function withTables(files: Record<string, string>, tables: readonly BuilderTable[], present: Record<string, string> = {}): Record<string, string> {
  // The model is told never to write one; if it does, the real rows win.
  const out = Object.fromEntries(Object.entries(files).filter(([path]) => !TABLE_FILE.test(path)));
  for (const table of tables) {
    if (!table.code) continue;
    const key = table.name.slice(12);
    for (const [from, body] of Object.entries(files)) {
      if (!/\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro)$/i.test(from) || !body.includes(table.name)) continue;
      const page = /\.html?$/i.test(from);
      for (const [, spec] of body.matchAll(new RegExp(`["']([^"'\\s]*${table.name})(?:\\.js)?["']`, 'g'))) {
        const parts = spec!.startsWith('@/') ? ['src'] : spec!.startsWith('/') ? [] : from.split('/').slice(0, -1);
        for (const step of spec!.replace(/^@\/|^\//, '').split('/')) { if (step === '..') parts.pop(); else if (step !== '.') parts.push(step); }
        const path = `${parts.join('/')}.js`;
        if (out[path] !== undefined || present[path] !== undefined) continue;
        const commonJs = !page && /\brequire\(\s*["']/.test(body) && !/^\s*import\s/m.test(body);
        const plain = page && !/<script\b[^>]*type=["']module["'][^>]*xroga-table-/i.test(body);
        // In a plain page every script shares one set of names, so its own are kept inside.
        out[path] = plain ? `${table.code.replace('\n', '\n(function () {\n')}(window.xrogaTables = window.xrogaTables || {})[${JSON.stringify(key)}] = { rows, columns };\n})();\n`
          : `${table.code}${commonJs ? 'module.exports = { rows, columns };' : 'export { rows, columns };'}\n`;
      }
    }
  }
  return out;
}
