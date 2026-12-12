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

export function auditSheets(sheets: SheetData[], limit = 25): Finding[] {
  const out: Finding[] = [];
  for (const sheet of sheets) {
    const values = new Map<string, string>();
    for (const r of sheet.rows) r.cells.forEach((v, c) => { if (v) values.set(`${r.n}:${c}`, v); });
    const masters = new Map<string, string>();
    for (const f of sheet.formulas) if (f.shared !== undefined && f.text) masters.set(f.shared, formulaShape(f.text, f.row, f.col));
    const shapes = new Map(sheet.formulas.map(f => [`${f.row}:${f.col}`, f.text ? formulaShape(f.text, f.row, f.col) : masters.get(f.shared ?? '') ?? '']));
    const add = (row: number, col: number, kind: Finding['kind'], detail: string) => out.push({ sheet: sheet.name, cell: `${colName(col)}${row}`, kind, detail });
    const isNumber = (v: string | undefined) => v !== undefined && v.trim() !== '' && Number.isFinite(Number(v));
    for (const [key, v] of values) {
      const [row, col] = key.split(':').map(Number) as [number, number];
      if (ERROR.test(v)) { add(row, col, 'error', v); continue; }
      const above = shapes.get(`${row - 1}:${col}`), below = shapes.get(`${row + 1}:${col}`), here = shapes.get(key);
      if (above && above === below && here !== above) {
        add(row, col, here === undefined ? 'typed-over-formula' : 'odd-formula', here === undefined ? `holds ${JSON.stringify(v.slice(0, 30))} where the cells above and below hold the same formula` : 'its formula differs from the identical ones above and below');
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
