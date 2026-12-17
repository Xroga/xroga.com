// `sheet_guard`: the safety net around a spreadsheet write, as code instead of advice. Before an overwrite the model passes the range it just read (`snapshot`); after the write it
// passes the range read back (`verify`) and gets formula errors, cells that stayed empty, rows shifted one column, and every cell that changed OUTSIDE the range it meant to write;
// `restore` hands back the exact rows to write to put the old content back. Patterns (snapshot-then-write undo stack, append undone by clearing, read-back error scan,
// "never retry an unclear write before reading the destination") follow the MIT-licensed Sheets MCP servers atc07/sheets-mcp and alanhoff/sheets-mcp; the code is written fresh.
import type { AgentTool } from './tools';

type Cell = string | number | boolean | null;
export interface Snapshot { label: string; sheet: string; range: string; values: Cell[][]; takenAt: number }

const ERROR_VALUE = /^#(?:REF!|DIV\/0!|N\/A|VALUE!|NAME\?|NUM!|NULL!|ERROR!|CALC!|SPILL!)/;
const MAX_STACK = 20;

export function parseCorner(range: string): { sheet: string; row: number; col: number } {
  const sheet = /^(.*)!/.exec(range)?.[1]?.replace(/^'|'$/g, '') ?? '';
  const m = /([A-Za-z]{1,3})(\d+)/.exec(range.replace(/^.*!/, '').replace(/\$/g, ''));
  if (!m) throw new Error(`"${range}" needs a start cell such as Budget!A2:C20`);
  let col = 0;
  for (const ch of m[1]!.toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64;
  return { sheet, row: Number(m[2]), col };
}
function addr(row: number, col: number): string {
  let n = col, s = '';
  while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); }
  return `${s}${row}`;
}
const blank = (v: Cell | undefined) => v === null || v === undefined || v === '';

export class SheetGuard {
  #stack: Snapshot[] = [];

  snapshot(range: string, values: Cell[][], label = ''): string {
    const { sheet } = parseCorner(range);
    this.#stack.push({ label: label || `write ${range}`, sheet, range, values: values.map(r => [...r]), takenAt: Date.now() });
    if (this.#stack.length > MAX_STACK) this.#stack.shift();
    const cells = values.reduce((n, r) => n + r.length, 0);
    return `Snapshot kept for ${range}: ${values.length} rows, ${cells} cells (${this.#stack.length} on the stack). Now write, then call sheet_guard verify with the range read back.`;
  }

  /** Compares a read-back with what was meant: errors, empties, a column shift, and (with a snapshot) changes outside the intended range. */
  verify(range: string, values: Cell[][], opts: { intended?: string; expectColumns?: number; expectRows?: number; requireFilled?: number[] } = {}): { ok: boolean; text: string } {
    const { row: r0, col: c0 } = parseCorner(range);
    const problems: string[] = [];
    const errors: string[] = [];
    values.forEach((row, r) => row.forEach((v, c) => { if (typeof v === 'string' && ERROR_VALUE.test(v)) errors.push(`${addr(r0 + r, c0 + c)} ${v}`); }));
    if (errors.length) problems.push(`formula errors in ${errors.length} cells: ${errors.slice(0, 8).join(', ')}${errors.length > 8 ? ', …' : ''}`);
    if (opts.expectRows !== undefined && values.length < opts.expectRows) problems.push(`only ${values.length} of ${opts.expectRows} expected rows came back`);
    const width = Math.max(0, ...values.map(r => r.length));
    if (opts.expectColumns !== undefined && width < opts.expectColumns) problems.push(`only ${width} of ${opts.expectColumns} expected columns are filled`);
    for (const col of opts.requireFilled ?? []) {
      const empty = values.map((r, i) => (blank(r[col]) ? addr(r0 + i, c0 + col) : '')).filter(Boolean);
      if (empty.length) problems.push(`column ${addr(1, c0 + col).replace(/\d+/, '')} has ${empty.length} empty cells that should be filled (${empty.slice(0, 5).join(', ')})`);
    }
    // A row typed with a newline in a grid lands one column right: the first column is empty while the rest is not.
    const shifted = values.filter(r => r.length > 1 && blank(r[0]) && r.slice(1).some(v => !blank(v))).length;
    if (shifted > 0 && shifted >= Math.max(1, Math.floor(values.length / 4))) problems.push(`${shifted} rows look shifted one column to the right (first column empty, the rest filled)`);
    const snap = [...this.#stack].reverse().find(s => s.sheet === parseCorner(range).sheet && s.range.replace(/^.*!/, '') !== '' );
    if (snap && opts.intended) {
      const { row: ir, col: ic } = parseCorner(opts.intended);
      const m = /:\$?([A-Za-z]{1,3})\$?(\d+)/.exec(opts.intended);
      let ec = ic, er = ir;
      if (m) { ec = 0; for (const ch of m[1]!.toUpperCase()) ec = ec * 26 + ch.charCodeAt(0) - 64; er = Number(m[2]); }
      const s0 = parseCorner(snap.range);
      const outside: string[] = [];
      snap.values.forEach((row, r) => row.forEach((before, c) => {
        const rr = s0.row + r, cc = s0.col + c;
        if (rr >= ir && rr <= er && cc >= ic && cc <= ec) return;
        const after = values[rr - r0]?.[cc - c0];
        if (String(before ?? '') !== String(after ?? '')) outside.push(`${addr(rr, cc)} was "${String(before ?? '')}" and is now "${String(after ?? '')}"`);
      }));
      if (outside.length) problems.push(`${outside.length} cells outside ${opts.intended} changed: ${outside.slice(0, 5).join('; ')}. Restore them.`);
    }
    return problems.length
      ? { ok: false, text: `NOT verified: ${problems.join('. ')}.` }
      : { ok: true, text: `Verified ${values.length} rows x ${width} columns: no formula errors, nothing shifted${opts.intended ? ', nothing outside ' + opts.intended + ' changed' : ''}.` };
  }

  /** The values to write back (to the snapshot's own range) to undo the last change, or why there is nothing. */
  restore(): { ok: boolean; text: string } {
    const snap = this.#stack.pop();
    if (!snap) return { ok: false, text: 'Nothing to restore: no snapshot was taken in this run.' };
    return { ok: true, text: `Write these values (user-entered, so formulas stay formulas) to ${snap.range} to undo "${snap.label}":\n${JSON.stringify(snap.values)}` };
  }
}

export const SHEET_GUARD_TOOL: AgentTool = {
  name: 'sheet_guard',
  source: 'agent',
  group: 'working',
  description:
    'Safety net around a spreadsheet write. action "snapshot": give range (with tab, e.g. Budget!A1:E30) and values (the 2D array you just read, formulas as text) BEFORE overwriting existing data. action "verify": give range and values read back AFTER the write, optional intended (the range you meant to write), expectRows, expectColumns, requireFilled (column offsets that must have no gaps): reports formula errors, gaps, rows shifted one column, and cells changed outside intended. action "restore": returns the exact values to write back to undo the last snapshot. Never say a write worked until verify says Verified.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['snapshot', 'verify', 'restore'] },
      range: { type: 'string' },
      values: { type: 'array', items: { type: 'array', items: {} } },
      label: { type: 'string' },
      intended: { type: 'string' },
      expectRows: { type: 'integer', minimum: 0 },
      expectColumns: { type: 'integer', minimum: 0 },
      requireFilled: { type: 'array', items: { type: 'integer', minimum: 0 } },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

export function runSheetGuardTool(guard: SheetGuard, args: Record<string, unknown>): { text: string; isError: boolean } {
  try {
    const action = String(args.action);
    const values = Array.isArray(args.values) ? (args.values as unknown[]).map(r => (Array.isArray(r) ? (r as Cell[]) : [r as Cell])) : [];
    const range = typeof args.range === 'string' ? args.range : '';
    if (action === 'restore') { const r = guard.restore(); return { text: r.text, isError: !r.ok }; }
    if (!range) throw new Error('range is required, with the tab name: Budget!A1:E30');
    if (action === 'snapshot') return { text: guard.snapshot(range, values, typeof args.label === 'string' ? args.label : ''), isError: false };
    if (action === 'verify') {
      const r = guard.verify(range, values, {
        ...(typeof args.intended === 'string' ? { intended: args.intended } : {}),
        ...(typeof args.expectRows === 'number' ? { expectRows: args.expectRows } : {}),
        ...(typeof args.expectColumns === 'number' ? { expectColumns: args.expectColumns } : {}),
        ...(Array.isArray(args.requireFilled) ? { requireFilled: (args.requireFilled as unknown[]).map(Number) } : {}),
      });
      return { text: r.text, isError: !r.ok };
    }
    throw new Error('action must be snapshot, verify or restore');
  } catch (e) {
    return { text: `error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
  }
}
