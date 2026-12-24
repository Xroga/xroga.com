// Spreadsheet success benchmark: a task is a starting sheet, a request and the cells that must show when it is done. A run is graded ONLY by the final sheet
// (outcome-based scoring, the method of Spreadsheet-RL, written fresh), and its trajectory (turns, calls, errors, time) is kept for reading afterwards (the
// idea of SheetCopilot's trajectory logs, no code taken). The tools are the product's own write_grid, read_sheet and data_ops against an in-memory sheet.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { DATA_OPS_TOOL } from '@src/agent/data-ops';
import { checkFormulas, type CellValue } from '@src/agent/formula-check';
import { xlsxBytes } from '@src/agent/office-write';
import { sameShown, WRITE_GRID_TOOL, type GridCall } from '@src/agent/grid-write';
import { AgentLoop } from '@src/agent/loop';
import { agentSystemPrompt, canvasRules, LAZY_CANVAS_RULES } from '@src/agent/prompt';
import { READ_SHEET_TOOL, readSheet } from '@src/agent/sheet-read';
import { skillsSection } from '@src/agent/skills';
import { FakeHost, FakeLayer } from '@src/agent/testing/fake-layer';
import { startingTools } from '@src/agent/tool-selection';
import { toolsForRun, type AgentTool } from '@src/agent/tools';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';

export interface SheetTask { id: string; task: string; start: string[][]; expect: Record<string, string> }

const address = (a: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(a.toUpperCase());
  if (!m) throw new Error(`not a cell: ${a}`);
  return { c: [...m[1]!].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, r: Number(m[2]) - 1 };
};

/** A grid that takes the keys write_grid sends and exports CSV like Google Sheets. */
export function virtualSheet(start: string[][]) {
  const cells: string[][] = start.map(r => [...r]);
  let r = 0, c = 0;
  const put = (v: string) => {
    while (cells.length <= r) cells.push([]);
    while (cells[r]!.length <= c) cells[r]!.push('');
    cells[r]![c] = v;
  };
  // Takes what a model may really send, as Google Sheets would: a tab moves right, a newline moves down, arrows move, Delete clears.
  const call: GridCall = async (tool, input) => {
    if (tool === 'type') {
      const text = String(input.text ?? '');
      if (input.target) {
        const jump = /^\s*\$?([A-Za-z]{1,3})\$?(\d+)/.exec(text);
        const target = JSON.stringify(input.target);
        if (/name box|"e1"/i.test(target) && jump) ({ r, c } = address(jump[1]! + jump[2]!));
        else if (/formula bar|"e2"/i.test(target)) put(text.replace(/\n$/, ''));
        else return { ok: false, text: 'error: type a cell address into the Name Box, then type the value without a target' };
      } else {
        const lines = text.split('\n');
        const start = c;
        lines.forEach((line, i) => {
          if (i) { r++; c = start; }
          line.split('\t').forEach((v, j) => { if (j) c++; if (v) put(v); });
        });
      }
    } else {
      for (const k of String(input.keys ?? input.key ?? '').split(' ')) {
        if (k === 'Tab' || k === 'ArrowRight') c++;
        else if (k === 'ArrowLeft') c = Math.max(0, c - 1);
        else if (k === 'Enter' || k === 'ArrowDown') r++;
        else if (k === 'ArrowUp') r = Math.max(0, r - 1);
        else if (k === 'Home') c = 0;
        else if (k === 'Delete' || k === 'Backspace') put('');
      }
    }
    return { ok: true, text: '' };
  };
  const shown = (): string[][] => {
    const width = Math.max(1, ...cells.map(x => x.length));
    const values: CellValue[][] = cells.map(row => Array.from({ length: width }, (_, i) => {
      const v = row[i] ?? '';
      return v !== '' && !v.startsWith('=') && Number.isFinite(Number(v)) ? Number(v) : v;
    }));
    const out = values.map(row => row.map(v => String(v ?? '')));
    for (const f of checkFormulas([{ name: 'Sheet1', rows: values }])) {
      const at = address(f.cell.replace(/^.*!/, ''));
      out[at.r]![at.c] = f.error ?? String(f.value ?? '');
    }
    return out;
  };
  const exportCsv: typeof fetch = async input => {
    if (new URL(String(input)).searchParams.get('format') === 'xlsx') {
      const rows = cells.map(row => row.map(v => (v !== '' && !v.startsWith('=') && Number.isFinite(Number(v)) ? Number(v) : v)));
      return new Response((await xlsxBytes([{ name: 'Sheet1', rows, formulas: true, cached: shown() }])) as BodyInit);
    }
    const range = new URL(String(input)).searchParams.get('range');
    let rows = shown();
    if (range) {
      const [a, b] = range.split(':');
      const from = address(a!), to = address(b ?? a!);
      rows = Array.from({ length: to.r - from.r + 1 }, (_, i) => Array.from({ length: to.c - from.c + 1 }, (_, j) => rows[from.r + i]?.[from.c + j] ?? ''));
    }
    const csv = rows.map(row => row.map(v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
    return new Response(csv, { headers: { 'content-type': 'text/csv' } });
  };
  return { call, cells, shown, exportCsv };
}

/** Which expected cells the final sheet does not show. Empty means the task succeeded. */
export function score(task: SheetTask, shown: string[][]): string[] {
  return Object.entries(task.expect).flatMap(([cell, want]) => {
    const { r, c } = address(cell);
    const got = shown[r]?.[c] ?? '';
    return (want === '' ? got === '' : sameShown(want, got)) ? [] : [`${cell} expected ${JSON.stringify(want)} got ${JSON.stringify(got)}`];
  });
}

export interface RunResult { id: string; passed: boolean; wrong: string[]; turns: number; toolErrors: number; ms: number; end: string; trajectory: Array<{ name: string; status: string; summary: string }> }

export type RunModel = ConstructorParameters<typeof AgentLoop>[0]['model'];

/** One task through the extension's real agent loop, system prompt, playbooks and tools; only the browser and the sheet are in memory. */
export async function runTask(task: SheetTask, model: RunModel, turnCap = 12): Promise<RunResult> {
  globalThis.indexedDB = new IDBFactory();
  const sheet = virtualSheet(task.start);
  const url = 'https://docs.google.com/spreadsheets/d/bench/edit#gid=0';
  const request = `In the Google Sheet that is open: ${task.task}`;
  const page = () => `Google Sheets "Benchmark". A canvas grid: cell values are not in this outline.\ncombobox "Name Box" [ref=e1]\ntextbox "Formula bar" [ref=e2]`;
  const trace = (line: string) => { if (process.env.XROGA_BENCH_TRACE) process.stdout.write(`  [${task.id}] ${line.slice(0, 300)}\n`); };
  const press = async (tool: 'type' | 'press', args: Record<string, unknown>) => ({ ...(await sheet.call(tool, args).then(r => { trace(`${tool} ${JSON.stringify(args)} -> ${r.ok ? 'ok' : r.text}`); return r; })), page: { tabId: 1, url, title: 'Benchmark', rev: 3 } as never });
  const layer = new FakeLayer({
    set: args => press('type', { target: args.target, text: String(args.value ?? '') }),
    snapshot: () => ({ ok: true, text: page(), page: { tabId: 1, url, title: 'Benchmark', rev: 3 } as never }),
    read: () => ({ ok: true, text: page() }),
    type: args => press('type', args),
    press: args => press('press', args),
  });
  layer.tabsData = { tabs: [{ tabId: 1, url, title: 'Benchmark', active: true }], activeTabId: 1 } as never;
  const { tools, full } = startingTools(toolsForRun({ pointAt: true, vision: false, agentTools: [WRITE_GRID_TOOL, READ_SHEET_TOOL, DATA_OPS_TOOL as unknown as AgentTool] }), request);
  const playbooks = skillsSection(request);
  const system = agentSystemPrompt({ tools: tools.map(t => t.name), lazyCanvas: LAZY_CANVAS_RULES }) + (playbooks ? `\n\n${playbooks}` : '');
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: request }] } });
  const trajectory: RunResult['trajectory'] = [];
  let turns = 0;
  const began = Date.now();
  const loop = new AgentLoop({
    conversationId: c.id, runId: `bench-${task.id}`, model, system, tools, fullTools: full, layer, host: new FakeHost(), turnCap, signal: AbortSignal.timeout(600_000), canvasRules: LAZY_CANVAS_RULES ? canvasRules(tools.map(t => t.name)) : undefined,
    emit: (event: { type: string; row?: { tool: string; status: string; summary?: string } }, entry?: unknown) => {
      if (process.env.XROGA_BENCH_RESULTS && event.type === 'tool_execution_end') process.stdout.write(`  [result] ${event.row?.tool} ${event.row?.status}: ${JSON.stringify(entry ?? '').slice(0, 700)}\n`);
      if (event.type === 'message_start') turns++;
      if (event.type === 'tool_execution_end' && event.row) trajectory.push({ name: event.row.tool, status: event.row.status, summary: String(event.row.summary ?? '').slice(0, 160) });
    },
    agentTool: async call => call.toolName === 'read_sheet'
      ? (r => { trace(`read_sheet ${JSON.stringify(call.input)} -> ${r.text.replace(/\n/g, ' / ')}`); return { text: r.text, isError: !r.ok }; })(await readSheet(url, call.input as { range?: string }, sheet.exportCsv))
      : { text: `error: ${call.toolName} is not part of this benchmark`, isError: true },
  });
  const end = await loop.run();
  await closeDb();
  const wrong = score(task, sheet.shown());
  return { id: task.id, passed: !wrong.length, wrong, turns, toolErrors: trajectory.filter(t => t.status !== 'ok' && t.status !== 'done').length, ms: Date.now() - began, end: `${end.outcome ?? end.status} ${end.cause ?? ""} ${end.reason ?? ""}`.trim(), trajectory };
}

const SALES = [['Region', 'Item', 'Amount'], ['North', 'Pen', '120'], ['South', 'Pen', '80'], ['North', 'Book', '200'], ['South', 'Book', '150']];

export const SHEET_TASKS: SheetTask[] = [
  { id: 'new-table', start: [], task: 'Starting at A1, make a table with headers Item and Cost, rows Rent 1200, Food 450, Travel 80, then a Total row with a formula.', expect: { A1: 'Item', B1: 'Cost', A2: 'Rent', B3: '450', A5: 'Total', B5: '1730' } },
  { id: 'add-column', start: SALES, task: 'In column D add a header Tax and put 10% of each Amount in it, as formulas.', expect: { D1: 'Tax', D2: '12', D5: '15' } },
  { id: 'append-row', start: SALES, task: 'Add one more sale after the last row: East, Bag, 60.', expect: { A6: 'East', B6: 'Bag', C6: '60', A5: 'South' } },
  { id: 'sum-by-group', start: SALES, task: 'Starting at E1 make a summary: headers Region and Total, one row for North and one for South, totals as formulas.', expect: { E1: 'Region', F2: '320', F3: '230' } },
  { id: 'fix-error', start: [['Name', 'Sales', 'Visits', 'Per visit'], ['Ali', '100', '4', '=B2/C2'], ['Sara', '90', '0', '=B3/C3']], task: 'Column D shows an error where there were no visits. Fix it so that cell shows 0, keeping the other results.', expect: { D2: '25', D3: '0', B3: '90' } },
  { id: 'lookup', start: [['Code', 'Price', '', 'Order', 'Price'], ['A1', '5', '', 'B2', ''], ['B2', '9', '', 'A1', '']], task: 'Fill E2:E3 with a lookup formula that gets the price of the code in column D.', expect: { E2: '9', E3: '5' } },
  { id: 'clean-duplicates', start: [['Email'], ['a@x.com'], ['A@x.com '], ['b@x.com']], task: 'Starting at C1 write the header Unique and below it the list of emails without duplicates (ignore case and spaces), lower case.', expect: { C1: 'Unique', C2: 'a@x.com', C3: 'b@x.com', C4: '' } },
  { id: 'short-total', start: [['Item', 'Cost'], ['Rent', '1200'], ['Food', '450'], ['Travel', '80'], ['Total', '=SUM(B2:B3)']], task: 'The total looks wrong. Fix it.', expect: { B5: '1730', B4: '80' } },
  { id: 'typed-over', start: [['Qty', 'Price', 'Line'], ['2', '5', '=A2*B2'], ['3', '4', '99'], ['4', '2', '=A4*B4']], task: 'One line total is wrong. Find it and fix it.', expect: { C3: '12', C2: '10', C4: '8' } },
  { id: 'keep-untouched', start: SALES, task: "Change the South Pen amount to 95. Change nothing else.", expect: { C3: '95', C2: '120', C4: '200', A3: 'South' } },
];

export function summarise(results: RunResult[]): string {
  const passed = results.filter(r => r.passed).length;
  return [`${passed}/${results.length} tasks succeeded`, ...results.map(r => `${r.passed ? 'pass' : 'FAIL'} ${r.id}: ${r.turns} turns, ${r.toolErrors} tool errors, ${(r.ms / 1000).toFixed(1)} s${r.wrong.length ? ` · ${r.wrong.join('; ')}` : ''}`)].join('\n');
}
