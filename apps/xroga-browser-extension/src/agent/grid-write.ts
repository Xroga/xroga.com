// write_grid: a whole table into any spreadsheet-like grid (Excel Online, Google Sheets, database grids) in ONE tool call. Code types each cell and presses Tab
// or Enter, so there is no model turn between cells and no clipboard (a paste makes some apps open a permission bubble the agent cannot see). One type call per
// cell, because a Tab moves focus and the typing guard rightly stops a single text that crosses it. Every keystroke goes through the run's own gates.
import type { AgentTool } from './tools';

export interface GridStepResult { ok: boolean; text: string; errorCode?: string }
export type GridCall = (tool: 'type' | 'press', input: Record<string, unknown>) => Promise<GridStepResult>;
export interface GridArgs { rows: unknown[][]; cell?: string; tabId?: number }

export function validateGrid(a: Partial<GridArgs>): string | null {
  if (!Array.isArray(a.rows) || !a.rows.length || a.rows.some(r => !Array.isArray(r))) return 'rows must be a list of rows, each a list of cell values';
  if (a.rows.every(r => !(r as unknown[]).length)) return 'rows have no cells';
  if (a.cell !== undefined && !/^[A-Za-z]{1,3}\d{1,7}$/.test(String(a.cell))) return 'cell is an address such as A1';
  return null;
}

const column = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));

export async function runWriteGrid(args: GridArgs, call: GridCall): Promise<{ ok: boolean; text: string }> {
  const tab = typeof args.tabId === 'number' ? { tabId: args.tabId } : {};
  const intent = 'Fill the spreadsheet';
  const at = args.cell ? /^([A-Za-z]+)(\d+)$/.exec(args.cell)! : null;
  if (at) {
    // Excel exposes its Name Box as a combobox, Google Sheets as a text box.
    let moved: GridStepResult = { ok: false, text: '' };
    for (const role of ['combobox', 'textbox']) {
      moved = await call('type', { ...tab, target: { role, name: 'Name Box' }, text: `${args.cell!.toUpperCase()}\n`, intent });
      if (moved.ok) break;
    }
    if (!moved.ok) return { ok: false, text: `write_grid · nothing written: could not go to ${args.cell} by the Name Box. Click the start cell yourself, then call write_grid without cell.\n${moved.text.slice(0, 300)}` };
  }
  const press = (keys: string) => call('press', { ...tab, keys, intent });
  let written = 0;
  for (let r = 0; r < args.rows.length; r++) {
    const row = args.rows[r]!;
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      let res: GridStepResult = { ok: true, text: '' };
      if (text) res = await call('type', { ...tab, text, intent });
      if (res.ok && c < row.length - 1) res = await press('Tab');
      if (!res.ok) return { ok: false, text: `write_grid · stopped at row ${r + 1}, column ${c + 1} after ${written} rows. Check the sheet, then continue from there.\n${res.text.slice(0, 300)}` };
    }
    let end = await press('Enter');
    // With a known start column the row always begins there again, whatever the app does after Enter.
    if (end.ok && at && r < args.rows.length - 1) {
      end = await press('Home');
      for (let i = 1; end.ok && i < column(at[1]!); i++) end = await press('ArrowRight');
    }
    if (!end.ok) return { ok: false, text: `write_grid · stopped at the end of row ${r + 1}. Check the sheet, then continue from there.\n${end.text.slice(0, 300)}` };
    written++;
  }
  const cells = args.rows.reduce((n, r) => n + r.length, 0);
  return { ok: true, text: `write_grid · typed ${written} rows (${cells} cells)${at ? ` from ${args.cell!.toUpperCase()}` : ''}. Not yet verified: look at the sheet once (screenshot) and check the first and last rows.` };
}

export const WRITE_GRID_TOOL: AgentTool = {
  name: 'write_grid',
  source: 'agent',
  group: 'acting',
  description:
    'Fill a spreadsheet-like grid on the page (Excel Online, Google Sheets, any table editor) with a whole table in ONE call: rows: [[cell, …], …]; strings starting = are formulas; cell: "A1" is where to start (via the Name Box). Use this instead of typing cells one by one, and never paste. Look once afterwards to verify.',
  parameters: {
    type: 'object',
    properties: { rows: { type: 'array', items: { type: 'array' } }, cell: { type: 'string' }, tabId: { type: 'number' } },
    required: ['rows'],
    additionalProperties: false,
  },
};
