// Silent spreadsheet defects show as a break in shape: a typed number inside a column of formulas, one formula unlike the ones around it, a total that stops
// short of its data. Finding them by rule costs no model turn and misses nothing for tiredness. The idea (audit by shape, not by eye)
// is from SheetXL's analysis skill (MIT); this is written fresh for Xroga and works on any .xlsx: an attachment, or a Google Sheet exported with its formulas.
import { colIndex, colName, type SheetData } from './office-read';

export interface Finding { sheet: string; cell: string; kind: 'error' | 'typed-over-formula' | 'odd-formula' | 'short-total'; detail: string }

const ERROR = /^#(REF!|DIV\/0!|NAME\?|VALUE!|N\/A|NUM!|NULL!|SPILL!|CALC!|ERROR!)/;

/** The formula with its references written relative to its own cell, so that filled-down copies look the same. */
export function formulaShape(text: string, row: number, col: number): string {
  return text.split(/("[^"]*")/).map((part, i) => i % 2 ? part : part.replace(/(?<![A-Za-z_\d.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g,
    (_m, fixedCol: string, letters: string, fixedRow: string, n: string) => `C${fixedCol ? `$${letters}` : `[${colIndex(letters) - col}]`}R${fixedRow ? `$${n}` : `[${Number(n) - row}]`}`)).join('');
}

/** A filled-down formula's own text: the master's references moved by the offset, `$` parts staying put. */
export function shiftFormula(text: string, rows: number, cols: number): string {
  return text.split(/("[^"]*")/).map((part, i) => i % 2 ? part : part.replace(/(?<![A-Za-z_\d.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g,
    (_m, fc: string, letters: string, fr: string, n: string) => `${fc}${fc ? letters : colName(colIndex(letters) + cols)}${fr}${fr ? n : Number(n) + rows}`)).join('');
}

/** Every formula with its own text: a filled-down follower gets its master's, moved. */
export function expandFormulas(sheet: SheetData): SheetData['formulas'] {
  const masters = new Map(sheet.formulas.filter(f => f.shared !== undefined && f.text).map(f => [f.shared!, f]));
  return sheet.formulas.map(f => {
    const m = !f.text && f.shared !== undefined ? masters.get(f.shared) : undefined;
    return { ...f, text: m ? shiftFormula(m.text, f.row - m.row, f.col - m.col) : f.text };
  });
}

/** What a cell is computed from and what depends on it (same tab), so a wrong number is followed to its root in one call (the idea of pi-for-excel's trace tool, MIT). */
export function traceCell(sheet: SheetData, ref: string): string {
  const target = ref.replace(/\$/g, '').toUpperCase();
  const all = expandFormulas(sheet);
  const refs = (text: string) => [...text.replace(/"[^"]*"/g, '').matchAll(/(?<![A-Za-z_\d.!])\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\d(A-Za-z_])/g)]
    .map(m => ({ text: m[0].replace(/\$/g, ''), c1: colIndex(m[1]!), r1: Number(m[2]), c2: colIndex(m[3] ?? m[1]!), r2: Number(m[4] ?? m[2]) }));
  const at = /^([A-Z]+)(\d+)$/.exec(target);
  if (!at) return `${ref} is not a cell address.`;
  const col = colIndex(at[1]!), row = Number(at[2]);
  const value = (r: number, c: number) => sheet.rows.find(x => x.n === r)?.cells[c] ?? '';
  const own = all.find(f => f.row === row && f.col === col);
  const from = own ? refs(own.text).map(x => x.r1 === x.r2 && x.c1 === x.c2 ? `${x.text}=${JSON.stringify(value(x.r1, x.c1).slice(0, 30))}` : x.text) : [];
  const used = all.filter(f => refs(f.text).some(x => col >= x.c1 && col <= x.c2 && row >= x.r1 && row <= x.r2)).map(f => `${f.ref} =${f.text}`);
  return `${target} shows ${JSON.stringify(value(row, col))}${own ? `, formula =${own.text}, from ${from.join(', ') || 'no cells'}` : ', a typed value'}. Used by: ${used.slice(0, 20).join('; ') || 'nothing on this tab'}${used.length > 20 ? ` and ${used.length - 20} more` : ''}.`;
}

export function auditSheets(sheets: SheetData[], limit = 25): Finding[] {
  const out: Finding[] = [];
  for (const sheet of sheets) {
    const values = new Map<string, string>();
    for (const r of sheet.rows) r.cells.forEach((v, c) => { if (v) values.set(`${r.n}:${c}`, v); });
    const masters = new Map<string, string>();
    for (const f of sheet.formulas) if (f.shared !== undefined && f.text) masters.set(f.shared, formulaShape(f.text, f.row, f.col));
    const shapes = new Map(sheet.formulas.map(f => [`${f.row}:${f.col}`, f.text ? formulaShape(f.text, f.row, f.col) : masters.get(f.shared ?? '') ?? '']));
    const add = (row: number, col: number, kind: Finding['kind'], detail: string) => out.push({ sheet: sheet.name, cell: `${colName(col)}${row}`, kind, detail });
    const isNumber = (v: string | undefined) => v !== undefined && v.trim() !== '' && Number.isFinite(Number(/\[(-?[\d.eE+-]+)\]$/.exec(v)?.[1] ?? v));
    for (const [key, v] of values) {
      const [row, col] = key.split(':').map(Number) as [number, number];
      if (ERROR.test(v)) { add(row, col, 'error', v); continue; }
      const above = shapes.get(`${row - 1}:${col}`), below = shapes.get(`${row + 1}:${col}`), here = shapes.get(key);
      if (above && above === below && here !== above) {
        add(row, col, here === undefined ? 'typed-over-formula' : 'odd-formula', here === undefined ? `holds ${JSON.stringify(v.slice(0, 30))} where the cells above and below hold the same formula: put that formula there, not a number` : 'its formula differs from the identical ones above and below');
      }
    }
    for (const f of sheet.formulas) {
      const m = /^SUM\(\$?([A-Z]{1,3})\$?(\d+):\$?([A-Z]{1,3})\$?(\d+)\)$/i.exec(f.text.trim());
      if (!m || m[1] !== m[3] || colIndex(m[1]!) !== f.col) continue;
      const from = Number(m[2]), to = Number(m[4]);
      const missed: number[] = [];
      for (let r = to + 1; r < f.row; r++) if (isNumber(values.get(`${r}:${f.col}`))) missed.push(r);
      for (let r = from - 1; r > 1 && isNumber(values.get(`${r}:${f.col}`)) && !shapes.has(`${r}:${f.col}`); r--) missed.push(r);
      if (missed.length) add(f.row, f.col, 'short-total', `=${f.text} leaves out ${missed.slice(0, 6).map(r => `${m[1]}${r}`).join(', ')}`);
    }
  }
  return out.slice(0, limit);
}

export function auditReport(sheets: SheetData[]): string {
  const found = auditSheets(sheets);
  if (!found.length) return '';
  return `Check these before relying on the numbers (found by shape; each may be intended): ${found.map(f => `${sheets.length > 1 ? `${f.sheet}!` : ''}${f.cell} ${f.kind}: ${f.detail}`).join('; ')}.`;
}
