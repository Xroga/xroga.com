// write_grid: a whole table into any spreadsheet-like grid (Excel Online, Google Sheets, database grids) in ONE tool call. Code types each cell and presses Tab
// or Enter, so there is no model turn between cells and no clipboard (a paste makes some apps open a permission bubble the agent cannot see). With a start cell,
// blocks of rows go in one type call each (sheet apps keep one key target); a grid with a field per cell, where the typing guard stops a text at the first Tab,
// is written one cell at a time. Every keystroke goes through the run's own gates.
import { parseCsv } from './sheet-read';
import type { AgentTool } from './tools';

export interface GridStepResult { ok: boolean; text: string; errorCode?: string }
/** Google's Name Box carries no label, so a search by name finds only the menu button beside it: its fixed id finds the box. */
export const NAME_BOX_CSS = '#t-name-box, input.waffle-name-box';
export type GridCall = (tool: 'type' | 'press' | 'find', input: Record<string, unknown>) => Promise<GridStepResult>;
export interface GridArgs { rows: unknown[][]; cell?: string; tabId?: number; overwrite?: boolean; header?: unknown[] }

/** Lead-book fields as sheet columns, in the order a lead list is read. */
export const LEAD_COLUMNS: Record<string, string> = {
  name: 'Name', company: 'Company', email: 'Email', phone: 'Phone', url: 'Post / link', website: 'Website', source: 'Source', fit: 'Need / fit',
  budget: 'Budget', publishedAt: 'Posted', route: 'Reach by', stage: 'Stage', value: 'Value', evidence: 'Evidence',
};
const LEAD_DEFAULT = ['name', 'company', 'email', 'phone', 'url', 'website', 'source', 'fit', 'publishedAt'];

/** The leads as a header and rows, so a whole lead list goes into a sheet without the model typing every value again (200 leads were minutes of output). */
export function leadGrid(leads: Array<Record<string, unknown>>, fields?: unknown): { header: string[]; rows: string[][] } {
  const wanted = Array.isArray(fields) ? fields.map(String).filter(f => f in LEAD_COLUMNS) : [];
  const cols = wanted.length ? wanted : LEAD_DEFAULT.filter(f => leads.some(l => l[f] !== undefined && l[f] !== ''));
  return { header: cols.map(c => LEAD_COLUMNS[c]!), rows: leads.map(l => cols.map(c => (l[c] === undefined || l[c] === null ? '' : String(l[c])))) };
}

/** The shown values of a written range (read_sheet's answer), or null when the tab cannot be read this way. */
export type ReadBack = (range: string) => Promise<string | null>;

const ERROR_SHOWN = /^#(REF!|DIV\/0!|NAME\?|VALUE!|N\/A|NUM!|NULL!|ERROR!|SPILL!|CALC!)/;
const numberOf = (s: string) => {
  const t = s.replace(/[$€£¥₹₨,\s]/g, '');
  const n = Number(t.replace(/%$/, ''));
  return t === '' || !Number.isFinite(n) ? NaN : t.endsWith('%') ? n / 100 : n;
};

/** A formula passes when it shows no error; a value passes when the cell shows the same text or number. */
export function sameShown(wrote: string, shown: string): boolean {
  if (wrote.startsWith('=')) return !ERROR_SHOWN.test(shown);
  if (wrote.trim().toLowerCase() === shown.trim().toLowerCase()) return true;
  const a = numberOf(wrote), b = numberOf(shown);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.005;
}

const columnName = (n: number): string => (n > 26 ? columnName(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));

/**
 * Closed loop: what was written is read back from the document itself and compared, so a wrong cell is named at once instead of being found (or missed) by looking.
 * The observe-and-correct loop is the idea of SheetCopilot (GPL, no code taken); independent read-back before calling work done is excel-ops' rule (MIT, idea only).
 */
export async function verifyGrid(rows: unknown[][], col: number, row: number, readBack: ReadBack, pause = 1500): Promise<string | null> {
  const width = Math.max(...rows.map(r => r.length));
  const range = `${columnName(col)}${row}:${columnName(col + width - 1)}${row + rows.length - 1}`;
  const check = async () => {
    const text = await readBack(range);
    if (text === null) return null;
    const body = text.split('\n').filter(l => /^\d+\| /.test(l)).map(l => l.replace(/^\d+\| /, '')).join('\n');
    const shown = parseCsv(body);
    const wrong: string[] = [];
    rows.forEach((r, i) => r.forEach((v, j) => {
      const wrote = cellText(v), got = shown[i]?.[j] ?? '';
      if (wrote && !sameShown(wrote, got)) wrong.push(`${columnName(col + j)}${row + i} wrote ${JSON.stringify(wrote.slice(0, 40))} shows ${JSON.stringify(got.slice(0, 40))}`);
    }));
    return wrong;
  };
  let wrong = await check();
  // The document can lag its own screen (Excel saves a few seconds after typing): a difference is read again, waiting longer, before it is reported.
  for (const wait of [pause, pause * 3]) {
    if (!wrong?.length) break;
    await new Promise(r => setTimeout(r, wait));
    wrong = await check();
  }
  if (wrong === null) return null;
  return wrong.length
    ? `Read back ${range}: ${wrong.length} cell${wrong.length === 1 ? '' : 's'} differ: ${wrong.slice(0, 12).join('; ')}. A different number or date format can be fine; otherwise rewrite only these cells.`
    : `Verified by reading ${range} back: every written cell matches, so no further read is needed.`;
}

/**
 * Whether rows just typed are where they were meant to go. Typing at the edge of a grid goes nowhere: in the last column Tab does not move and in the last
 * row Enter does not, so every value lands on the same cell (tester, 2026-12-26: an hour of typing into Z159). A row that reads back empty, or most of the
 * range empty, means the rows did not land. A number or date shown in another format is not empty, and a formula may show nothing, so neither counts.
 * Gives the index of the first row that is not there, or null when the rows are there or the tab cannot be read.
 */
export async function lostFrom(rows: unknown[][], col: number, row: number, readBack: ReadBack, pause = 1500): Promise<number | null> {
  let first: number | null = null;
  const width = Math.max(...rows.map(r => r.length));
  const range = `${columnName(col)}${row}:${columnName(col + width - 1)}${row + rows.length - 1}`;
  for (const wait of [0, pause, pause * 3]) {
    if (wait) await new Promise(r => setTimeout(r, wait));
    const text = await readBack(range);
    if (text === null) return null;
    const shown = parseCsv(text.split('\n').filter(l => /^\d+\| /.test(l)).map(l => l.replace(/^\d+\| /, '')).join('\n'));
    let wrote = 0, missing = 0, emptyRow = -1;
    rows.forEach((r, i) => {
      let here = 0, gone = 0;
      r.forEach((v, j) => {
        const text = cellText(v);
        if (!text || text.startsWith('=')) return;
        here++;
        if (!(shown[i]?.[j] ?? '').trim()) gone++;
      });
      wrote += here;
      missing += gone;
      if (emptyRow < 0 && here && gone === here) emptyRow = i;
    });
    if (emptyRow < 0 && missing * 2 <= wrote) return null;
    first = Math.max(emptyRow, 0);
  }
  return first;
}

/**
 * The cells a write would replace (only those whose shown value differs). Typing over someone's data cannot be taken back by looking, so it is refused until
 * the call says overwrite; pi-for-excel (MIT) guards its writes the same way. Null when the tab cannot be read.
 */
export async function occupiedCells(rows: unknown[][], col: number, row: number, readBack: ReadBack): Promise<string[] | null> {
  const width = Math.max(...rows.map(r => r.length));
  const text = await readBack(`${columnName(col)}${row}:${columnName(col + width - 1)}${row + rows.length - 1}`);
  if (text === null) return null;
  const shown = parseCsv(text.split('\n').filter(l => /^\d+\| /.test(l)).map(l => l.replace(/^\d+\| /, '')).join('\n'));
  const taken: string[] = [];
  rows.forEach((r, i) => r.forEach((v, j) => {
    const wrote = cellText(v), had = shown[i]?.[j] ?? '';
    if (wrote && had.trim() && (wrote.startsWith('=') || !sameShown(wrote, had))) taken.push(`${columnName(col + j)}${row + i} ${JSON.stringify(had.slice(0, 30))}`);
  }));
  return taken;
}

export function validateGrid(a: Partial<GridArgs>): string | null {
  if (!Array.isArray(a.rows) || !a.rows.length || a.rows.some(r => !Array.isArray(r))) return 'rows must be a list of rows, each a list of cell values';
  if (a.rows.every(r => !(r as unknown[]).length)) return 'rows have no cells';
  if (a.cell !== undefined && !/^[A-Za-z]{1,3}\d{1,7}$/.test(String(a.cell)) && !/^end(:[A-Za-z]{1,3})?$/i.test(String(a.cell))) return 'cell is an address such as A1, or "end" to add below the last filled row';
  return null;
}

const column = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/[\t\r\n]+/g, ' '));

/**
 * The first empty row below a sheet's data, read from the document (every row number the read shows with a value counts), so a list that already has 150 rows
 * goes on at row 151 instead of the model guessing a row or starting a new sheet (tester, 2026-12-23). Null when the tab cannot be read this way.
 */
export async function nextEmptyRow(readBack: ReadBack, first = 'A', width = 8, chunk = 5000): Promise<number | null> {
  const start = column(first);
  let last = 0;
  for (let from = 1; from < 2_000_000; from += chunk) {
    const text = await readBack(`${columnName(start)}${from}:${columnName(start + width - 1)}${from + chunk - 1}`);
    if (text === null) return from === 1 ? null : last + 1;
    // read_sheet trims the blank rows under the data and says how many lines remain: that count is where the data ends in this part.
    const lines = Number(/ (\d+) lines?, CSV/.exec(text)?.[1] ?? NaN);
    if (!Number.isFinite(lines)) return from === 1 ? null : last + 1;
    const firstRow = /^1\| (.*)$/m.exec(text)?.[1] ?? '';
    const empty = lines <= 1 && firstRow.replace(/[",\s]/g, '') === '';
    if (!empty) last = from - 1 + lines;
    if (empty || lines < chunk) break;
  }
  return last + 1;
}

export async function runWriteGrid(args: GridArgs, call: GridCall, readBack?: ReadBack): Promise<{ ok: boolean; text: string }> {
  const tab = typeof args.tabId === 'number' ? { tabId: args.tabId } : {};
  const end = args.cell ? /^end(?::([A-Za-z]{1,3}))?$/i.exec(args.cell) : null;
  if (end) {
    const row = readBack ? await nextEmptyRow(readBack, end[1] ?? 'A').catch(() => null) : null;
    if (row === null) return { ok: false, text: 'write_grid · nothing written: this tab cannot be read to find the last filled row. Read the sheet (read_sheet) to see where its data ends, then give that row as cell.' };
    args = { ...args, cell: `${(end[1] ?? 'A').toUpperCase()}${row}` };
  }
  // With no start cell the text went wherever the cursor happened to be, unchecked. A sheet that can be read gets the first empty row instead.
  if (!args.cell && readBack) {
    const row = await nextEmptyRow(readBack, 'A').catch(() => null);
    if (row !== null) args = { ...args, cell: `A${row}` };
  }
  // A header goes in only at the top of an empty sheet; below existing rows the sheet already has its own.
  if (args.header?.length && (!args.cell || /^[A-Za-z]+1$/.test(args.cell))) args = { ...args, rows: [args.header, ...args.rows] };
  const intent = 'Fill the spreadsheet';
  const at = args.cell ? /^([A-Za-z]+)(\d+)$/.exec(args.cell)! : null;
  if (at && readBack && !args.overwrite) {
    const taken = await occupiedCells(args.rows, column(at[1]!), Number(at[2]), readBack).catch(() => null);
    if (taken?.length) return { ok: false, text: `write_grid · nothing written: ${taken.length} cell${taken.length === 1 ? '' : 's'} already hold data: ${taken.slice(0, 8).join('; ')}. If replacing them is what was asked, call again with overwrite true; otherwise write to empty cells.` };
  }
  // Excel exposes its Name Box as a combobox, Google Sheets as a text box.
  const goTo = async (addr: string): Promise<GridStepResult> => {
    let moved: GridStepResult = { ok: false, text: '' };
    for (const role of ['combobox', 'textbox']) {
      moved = await call('type', { ...tab, target: { role, name: 'Name Box' }, text: `${addr.toUpperCase()}\n`, intent });
      if (moved.ok) return moved;
    }
    const found = await call('find', { ...tab, css: NAME_BOX_CSS });
    const ref = found.ok ? /\[([a-z]{1,4}\d+)\]/.exec(found.text)?.[1] : undefined;
    if (!ref) return moved;
    // The box holds the current address, and typing alone adds to it: it is selected first, so the new address replaces it.
    const selected = await call('press', { ...tab, target: { ref }, keys: 'Mod+a', intent });
    return selected.ok ? call('type', { ...tab, text: `${addr.toUpperCase()}\n`, intent }) : selected;
  };
  if (at) {
    const moved = await goTo(args.cell!);
    if (!moved.ok) return { ok: false, text: `write_grid · nothing written: could not go to ${args.cell} by the Name Box. Look at the sheet, then give a start cell that exists in it.\n${moved.text.slice(0, 300)}` };
  }
  const press = (keys: string) => call('press', { ...tab, keys, intent });
  let written = 0;
  // Fast path: in a sheet app every key goes to one hidden editor, so a block of rows is typed in ONE call (Tab between cells, Enter ends a row and the app returns
  // to the block's first column), and the next block starts from the Name Box, so columns can never drift. 1,000 rows were about 12,000 calls one cell at a time,
  // each through every gate: slow, and one failed call stopped the whole write (tester, 2026-12-23). A grid with a field per cell stops that typing at the first
  // Tab: the rest is then written one cell at a time, as before.
  let fast = !!at;
  const BLOCK = 10;
  // The sheet is read back as it is filled: after every block, so a write that is going nowhere stops there, not at the end.
  let checkedRows = 0;
  const offTrack = async (): Promise<string | null> => {
    if (!at || !readBack) return null;
    const rows = args.rows.slice(checkedRows, written), first = Number(at[2]) + checkedRows;
    const lost = rows.length ? await lostFrom(rows, column(at[1]!), first, readBack).catch(() => null) : null;
    if (lost === null) { checkedRows = written; return null; }
    const width = Math.max(...rows.map(r => r.length));
    const resume = first + lost;
    return `write_grid · stopped: the rows from ${at[1]!.toUpperCase()}${resume} did not land in the sheet (read back empty). Its grid most likely ends before row ${first + rows.length - 1} or column ${columnName(column(at[1]!) + width - 1)}, where Tab and Enter stop moving and every value lands on one cell. Look at the sheet, add rows or columns (the "Add more rows" button under the last row, or the Insert menu) or choose a start column that fits, restore any cell that was typed over, then call write_grid again with overwrite true, cell ${at[1]!.toUpperCase()}${resume} and the rows not yet written (${args.rows.length - checkedRows - lost} of ${args.rows.length}).`;
  };
  while (fast && written < args.rows.length) {
    const block = args.rows.slice(written, written + BLOCK);
    if (written > 0) {
      const moved = await goTo(`${at![1]}${Number(at![2]) + written}`);
      if (!moved.ok) { fast = false; break; }
    }
    const text = block.map(r => r.map(cellText).join('\t')).join('\n') + '\n';
    const res = await call('type', { ...tab, text, intent });
    if (!res.ok) {
      // Part of the block may have gone in: it is typed again cell by cell from its first row (the same values over the same cells).
      fast = false;
      const back = await goTo(`${at![1]}${Number(at![2]) + written}`);
      if (!back.ok) return { ok: false, text: `write_grid · stopped after ${written} rows: the sheet did not take a block of rows and the Name Box could not return to row ${written + 1}. Check the sheet, then continue from there.\n${res.text.slice(0, 300)}` };
      break;
    }
    written += block.length;
    const lost = await offTrack();
    if (lost) return { ok: false, text: lost };
  }
  for (let r = written; r < args.rows.length; r++) {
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
    if (written - checkedRows >= (checkedRows ? BLOCK : 1)) {
      const lost = await offTrack();
      if (lost) return { ok: false, text: lost };
    }
  }
  const cells = args.rows.reduce((n, r) => n + r.length, 0);
  const checked = at && readBack ? await verifyGrid(args.rows, column(at[1]!), Number(at[2]), readBack).catch(() => null) : null;
  return { ok: true, text: `write_grid · typed ${written} rows (${cells} cells)${at ? ` from ${args.cell!.toUpperCase()}` : ''}. ${checked ?? 'Not yet verified: look at the sheet once (screenshot) and check the first and last rows.'}` };
}

export const WRITE_GRID_TOOL: AgentTool = {
  name: 'write_grid',
  source: 'agent',
  group: 'acting',
  description:
    'Fill a grid on the page (Google Sheets, Excel Online, any table editor) with a whole table in ONE call: rows [[cell, …]] (= starts a formula), or fromLeads true for the saved leads not yet written (no retyping; call it each round). cell: "A1" or "end" (below the last row). newSheet true: makes a new Google Sheet in their account first and returns its link (with fromLeads: the delivered lead list). Never type cells one by one or paste. Existing data is kept unless overwrite. It checks its own result.',
  parameters: {
    type: 'object',
    properties: { rows: { type: 'array', items: { type: 'array' } }, fromLeads: { type: 'boolean' }, newSheet: { type: 'boolean' }, withEmail: { type: 'boolean', description: 'With fromLeads: only leads that have an e-mail' }, fields: { type: 'array', items: { type: 'string' } }, cell: { type: 'string' }, tabId: { type: 'number' }, overwrite: { type: 'boolean' } },
    additionalProperties: false,
  },
};
