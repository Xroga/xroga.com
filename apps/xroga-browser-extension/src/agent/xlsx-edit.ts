// `edit_xlsx`: changes cells of an EXISTING .xlsx/.xlsm and keeps everything else exactly as it was: charts, pictures, macros (vbaProject), styles, defined names, other sheets.
// A workbook is a zip of XML parts; only the sheet part(s) that are edited, and the calculation chain that would go stale, are touched. Every other part is copied byte for byte.
// Approach follows how ExcelJS/openpyxl keep unknown parts (and the cautions they document: a changed formula needs a recalculation, a stale calcChain makes Excel "repair"
// the file); written fresh, with no library, on the zip reader and writer the extension already has.
import { ZipFile } from './zip-read';
import { buildZip, type ZipEntry } from './zip-write';
import type { AgentTool } from './tools';
import { checkFormulas, formulaReport, type CheckSheet } from './formula-check';

export interface CellEdit { sheet: string; cell: string; value?: string | number | boolean | null; formula?: string }
export interface RowAppend { sheet: string; rows: Array<Array<string | number | boolean | null>> }
export interface XlsxEditResult { bytes: Uint8Array; edited: number; appended: number; kept: number; notes: string[]; formulas: string; changes: string[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const colNum = (s: string) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
const colLetters = (n: number) => { let s = ''; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };

function parseAddr(cell: string): { col: number; row: number } {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(cell.trim());
  if (!m) throw new Error(`"${cell}" is not a cell address such as B7`);
  return { col: colNum(m[1]!), row: Number(m[2]) };
}

function cellXml(ref: string, style: string, edit: { value?: CellEdit['value']; formula?: string }): string {
  const s = style ? ` s="${style}"` : '';
  if (edit.formula !== undefined) return `<c r="${ref}"${s}><f>${esc(edit.formula.replace(/^=/, ''))}</f></c>`;
  const v = edit.value;
  if (v === null || v === undefined || v === '') return `<c r="${ref}"${s}/>`;
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (typeof v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

/** Puts one cell into a sheet's XML in its row and column order, keeping the cell's existing style. Refuses a shared-formula master. */
export function setCell(xml: string, ref: string, edit: { value?: CellEdit['value']; formula?: string }): string {
  const { col, row } = parseAddr(ref);
  const rowRe = new RegExp(`<row\\b[^>]*\\br="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
  const rm = rowRe.exec(xml);
  if (!rm) {
    const fresh = `<row r="${row}">${cellXml(ref, '', edit)}</row>`;
    const rows = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)];
    const after = rows.find(m => Number(m[1]) > row);
    if (after) return xml.slice(0, after.index) + fresh + xml.slice(after.index);
    if (/<sheetData\s*\/>/.test(xml)) return xml.replace(/<sheetData\s*\/>/, `<sheetData>${fresh}</sheetData>`);
    return xml.replace('</sheetData>', `${fresh}</sheetData>`);
  }
  let rowXml = rm[0];
  if (rowXml.endsWith('/>') && !rowXml.includes('</row>')) rowXml = rowXml.replace(/\s*\/>$/, '></row>');
  const cellRe = new RegExp(`<c\\b[^>]*\\br="${ref.toUpperCase().replace(/\$/g, '')}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`);
  const cm = cellRe.exec(rowXml);
  if (cm) {
    if (/<f\b[^>]*\bt="shared"[^>]*\bref=/.test(cm[0])) throw new Error(`${ref} holds the master of a shared formula range: editing it would break its neighbours`);
    if (/<f\b[^>]*\bt="array"/.test(cm[0])) throw new Error(`${ref} is part of an array formula`);
    const style = /\bs="(\d+)"/.exec(cm[0])?.[1] ?? '';
    rowXml = rowXml.replace(cm[0], cellXml(ref.toUpperCase(), style, edit));
  } else {
    const fresh = cellXml(ref.toUpperCase(), '', edit);
    const cells = [...rowXml.matchAll(/<c\b[^>]*\br="\$?([A-Z]{1,3})\d+"/g)];
    const next = cells.find(m => colNum(m[1]!) > col);
    rowXml = next ? rowXml.slice(0, next.index) + fresh + rowXml.slice(next.index) : rowXml.replace('</row>', `${fresh}</row>`);
  }
  return xml.replace(rm[0], rowXml);
}

/** Asks Excel to recalculate every formula when the file opens (a new formula has no stored result). */
function withFullCalc(wb: string): string {
  if (/<calcPr\b/.test(wb)) return wb.replace(/<calcPr\b([^>]*?)\/?>/, (_m, a: string) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`);
  if (/<extLst\b/.test(wb)) return wb.replace(/<extLst\b/, '<calcPr fullCalcOnLoad="1"/><extLst');
  return wb.replace(/<\/workbook>\s*$/, '<calcPr fullCalcOnLoad="1"/></workbook>');
}

function lastRow(xml: string): number {
  let max = 0;
  for (const m of xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)) max = Math.max(max, Number(m[1]));
  return max;
}

/** The cells of one sheet as a grid (row 1 first): a formula as "=…", otherwise the stored value. A shared formula's followers keep their stored value. */
export function sheetGrid(xml: string, shared: readonly string[]): unknown[][] {
  const rows: unknown[][] = [];
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = m[1]!, body = m[2] ?? '';
    const ref = /\br="([A-Z]{1,3})(\d+)"/.exec(attrs);
    if (!ref) continue;
    const f = /<f\b[^>]*?>([\s\S]*?)<\/f>/.exec(body)?.[1];
    const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    const type = /\bt="(\w+)"/.exec(attrs)?.[1];
    let value: unknown;
    if (f) value = `=${unesc(f)}`;
    else if (type === 's') value = shared[Number(v)];
    else if (type === 'inlineStr') value = unesc([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
    else if (type === 'str' || type === 'e') value = v === undefined ? undefined : unesc(v);
    else if (type === 'b') value = v === '1';
    else value = v === undefined ? undefined : Number(v);
    const r = Number(ref[2]) - 1;
    (rows[r] ??= [])[colNum(ref[1]!) - 1] = value;
  }
  return Array.from(rows, row => Array.from(row ?? []));
}

const show = (v: unknown) => (v === undefined || v === null || v === '' ? 'empty' : JSON.stringify(v).slice(0, 40));

/** Edits the cells and appends the rows, then returns the new file. Throws a sentence when a sheet or cell cannot be edited. */
export async function editXlsx(input: Uint8Array, edits: readonly CellEdit[], appends: readonly RowAppend[] = []): Promise<XlsxEditResult> {
  const zip = new ZipFile(input);
  const workbook = await zip.text('xl/workbook.xml');
  const rels = await zip.text('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('this is not a spreadsheet workbook (no xl/workbook.xml)');
  const targets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const t = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && t) targets.set(id, t.startsWith('/') ? t.slice(1) : `xl/${t}`);
  }
  const sheets = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(m[0])?.[1];
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    const part = rid ? targets.get(rid) : undefined;
    if (name && part) sheets.set(unesc(name).toLowerCase(), part);
  }
  const partOf = (sheet: string) => {
    const p = sheets.get(sheet.toLowerCase());
    if (!p) throw new Error(`there is no sheet named "${sheet}" (sheets: ${[...sheets.keys()].join(', ')})`);
    return p;
  };
  const changed = new Map<string, string>();
  const load = async (part: string) => changed.get(part) ?? (await zip.text(part)) ?? (() => { throw new Error(`the sheet part ${part} is missing`); })();
  let edited = 0, appended = 0;
  // What each edited cell held before and holds now, so the person can check the change without opening both files.
  const changes: string[] = [];
  const sharedXml = (await zip.text('xl/sharedStrings.xml')) ?? '';
  const shared = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => unesc([...m[1]!.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  for (const e of edits) {
    if (e.formula === undefined && e.value === undefined) throw new Error(`the edit for ${e.sheet}!${e.cell} needs a value or a formula`);
    const part = partOf(e.sheet);
    const before = await load(part);
    const at = parseAddr(e.cell);
    const was = sheetGrid(before, shared)[at.row - 1]?.[at.col - 1];
    changed.set(part, setCell(before, e.cell, e));
    if (changes.length < 20) changes.push(`${e.sheet}!${e.cell.toUpperCase()}: ${show(was)} -> ${show(e.formula !== undefined ? `=${e.formula.replace(/^=/, '')}` : e.value)}`);
    edited++;
  }
  for (const a of appends) {
    const part = partOf(a.sheet);
    let xml = await load(part);
    let row = lastRow(xml);
    for (const r of a.rows) {
      row++;
      r.forEach((v, i) => {
        const text = typeof v === 'string' && v.startsWith('=') && v.length > 1;
        xml = setCell(xml, `${colLetters(i + 1)}${row}`, text ? { formula: String(v) } : { value: v });
      });
      appended++;
    }
    changed.set(part, xml);
  }
  const notes: string[] = [];
  if (appended > 0) notes.push('appended rows sit below the table: a filter, table or chart range on that sheet was not extended');
  const out: ZipEntry[] = [];
  let kept = 0;
  for (const entry of zip.entries) {
    if (entry.isDirectory) continue;
    const name = entry.name;
    // A stale calculation chain makes Excel offer to "repair" the file: drop it (Excel rebuilds it) and its two references.
    if (name.toLowerCase() === 'xl/calcchain.xml') { notes.push('the calculation chain was dropped so Excel rebuilds it'); continue; }
    let data: Uint8Array | string | undefined;
    if (changed.has(name)) data = changed.get(name);
    else if (name === 'xl/workbook.xml' && edited + appended > 0) data = withFullCalc(workbook);
    else if (name === 'xl/_rels/workbook.xml.rels') data = rels.replace(/<Relationship\b[^>]*calcChain[^>]*\/>/gi, '');
    else if (name === '[Content_Types].xml') data = (await zip.text(name))!.replace(/<Override\b[^>]*calcChain[^>]*\/>/gi, '');
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data ?? (await zip.bytes(name))!;
    if (typeof data !== 'string') kept++;
    out.push({ name, data: bytes });
  }
  // The formulas of the edited workbook are calculated here (all sheets, so references between sheets resolve), so a broken one is said now.
  const names = new Map([...workbook.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map(m => [unesc(m[1]!).toLowerCase(), unesc(m[1]!)]));
  const check: CheckSheet[] = [];
  for (const [key, part] of sheets) check.push({ name: names.get(key) ?? key, rows: sheetGrid(await load(part), shared) });
  const formulas = formulaReport(checkFormulas(check));
  return { bytes: await buildZip(out), edited, appended, kept, notes, formulas, changes };
}

export const EDIT_XLSX_TOOL: AgentTool = {
  name: 'edit_xlsx',
  source: 'agent',
  group: 'files',
  description:
    'Change cells of an EXISTING Excel file the person attached (attachmentId) and save the result as a new file in Downloads; the original is never changed. Charts, pictures, macros, styles and other sheets stay exactly as they were. edits: [{ sheet, cell: "B7", value | formula: "=SUM(B2:B6)" }]; appendRows: [{ sheet, rows: [[cell, …], …] }] (rows go after the last used row; strings starting = are formulas). The reply lists what changed; formulas recalculate when the file opens. Use make_document for a NEW file.',
  parameters: {
    type: 'object',
    properties: {
      attachmentId: { type: 'string' },
      filename: { type: 'string', maxLength: 110 },
      edits: { type: 'array', maxItems: 20000, items: { type: 'object' } },
      appendRows: { type: 'array', maxItems: 50, items: { type: 'object' } },
    },
    required: ['attachmentId'],
    additionalProperties: false,
  },
};
