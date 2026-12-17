// `sheets_requests`: turns a short list of spreadsheet operations (header style, freeze, widths, number formats, conditional colour, dropdowns, filter, merge, chart, protection,
// new tab) into the exact `requests` array of ONE Google Sheets batchUpdate call. The model names what it wants in A1 ranges; this writes the verbose API JSON, so a whole
// formatting pass is one connected-app call instead of dozens of turns, and a bad range or colour is caught here before anything is sent. Written fresh for Xroga after reading
// the request shapes of the Sheets API reference and the MIT-licensed Sheets MCP servers (A1-x-Tech, mcp-z). Pure: computes, calls nothing.
import type { AgentTool } from './tools';

export interface GridRange { sheetId: number; startRowIndex?: number; endRowIndex?: number; startColumnIndex?: number; endColumnIndex?: number }

const COLORS: Record<string, string> = { red: 'f4cccc', green: 'd9ead3', yellow: 'fff2cc', blue: 'cfe2f3', orange: 'fce5cd', grey: 'efefef', gray: 'efefef', white: 'ffffff', black: '000000', darkblue: '1f3864' };

export function rgb(color: unknown): { red: number; green: number; blue: number } {
  const raw = String(color ?? '').trim().toLowerCase().replace('#', '');
  const hex = COLORS[raw] ?? raw;
  if (!/^[0-9a-f]{6}$/.test(hex)) throw new Error(`"${String(color)}" is not a colour: use a name (red, green, yellow, blue, orange, grey) or a 6-digit hex like #1f3864`);
  const n = (i: number) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000;
  return { red: n(0), green: n(2), blue: n(4) };
}

function colIndex(s: string): number {
  let n = 0;
  for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

/** "A1:C10", "B:B", "2:5", "A1" (an optional "Tab!" prefix is ignored: the sheetId is given separately). Half-open indexes like the API. */
export function gridRange(a1: unknown, sheetId: number): GridRange {
  const text = String(a1 ?? '').replace(/^.*!/, '').replace(/\$/g, '').trim();
  const m = /^([A-Za-z]{1,3})?(\d+)?(?::([A-Za-z]{1,3})?(\d+)?)?$/.exec(text);
  if (!text || !m || (!m[1] && !m[2])) throw new Error(`"${String(a1)}" is not an A1 range: use A1, A1:C10, B:B or 2:5`);
  const [, c1, r1, c2, r2] = m;
  const out: GridRange = { sheetId };
  if (c1) { out.startColumnIndex = colIndex(c1); out.endColumnIndex = (c2 ? colIndex(c2) : colIndex(c1)) + 1; }
  if (r1) { out.startRowIndex = Number(r1) - 1; out.endRowIndex = (r2 ? Number(r2) : Number(r1)); }
  if (!text.includes(':')) return out;
  if (c1 && !c2 && m[3] === undefined && r2 && !r1) return out;
  return out;
}

export interface SheetsOp {
  op: 'header' | 'freeze' | 'widths' | 'number_format' | 'bold' | 'background' | 'conditional' | 'dropdown' | 'validate_number' | 'filter' | 'merge' | 'chart' | 'protect' | 'add_tab' | 'note' | 'pivot';
  /** pivot: column letters of the data range to group by (rows), to spread across, and to total. */
  group?: string[]; across?: string[]; sum?: string[]; summarize?: 'SUM' | 'COUNTA' | 'AVERAGE' | 'MIN' | 'MAX';
  range?: string; rows?: number; columns?: number; width?: number; pattern?: string; color?: string; textColor?: string;
  /** conditional: GREATER_THAN, LESS_THAN, EQUAL, TEXT_CONTAINS, BLANK, NOT_BLANK, CUSTOM_FORMULA */
  when?: string; values?: Array<string | number>; list?: string[]; min?: number; max?: number;
  type?: 'COLUMN' | 'BAR' | 'LINE' | 'PIE' | 'AREA' | 'SCATTER'; anchor?: string; title?: string; description?: string; warnOnly?: boolean; text?: string; tab?: string;
}

const NUMBER_PATTERNS: Record<string, { type: string; pattern: string }> = {
  currency: { type: 'CURRENCY', pattern: '$#,##0.00' }, percent: { type: 'PERCENT', pattern: '0.0%' }, integer: { type: 'NUMBER', pattern: '#,##0' },
  decimal: { type: 'NUMBER', pattern: '#,##0.00' }, date: { type: 'DATE', pattern: 'yyyy-mm-dd' }, datetime: { type: 'DATE_TIME', pattern: 'yyyy-mm-dd hh:mm' },
};
const CONDITIONS = ['GREATER_THAN', 'LESS_THAN', 'EQUAL', 'NOT_EQUAL', 'TEXT_CONTAINS', 'BLANK', 'NOT_BLANK', 'NUMBER_BETWEEN', 'CUSTOM_FORMULA'];

function repeatCell(range: GridRange, cell: Record<string, unknown>, fields: string) {
  return { repeatCell: { range, cell: { userEnteredFormat: cell }, fields: `userEnteredFormat(${fields})` } };
}

/** The batchUpdate `requests` for these operations on the tab whose numeric sheetId is `sheetId`. Throws a sentence naming the first bad operation. */
export function compileSheetsRequests(ops: SheetsOp[], sheetId: number): unknown[] {
  const requests: unknown[] = [];
  ops.forEach((o, i) => {
    const at = `operation ${i + 1} (${String(o.op)})`;
    try {
      const r = (): GridRange => gridRange(o.range, sheetId);
      switch (o.op) {
        case 'header': {
          const range = o.range ? r() : { sheetId, startRowIndex: 0, endRowIndex: 1 };
          requests.push(repeatCell(range, { textFormat: { bold: true, foregroundColor: rgb(o.textColor ?? 'white') }, backgroundColor: rgb(o.color ?? 'darkblue'), horizontalAlignment: 'CENTER' }, 'textFormat,backgroundColor,horizontalAlignment'));
          break;
        }
        case 'freeze':
          requests.push({ updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: o.rows ?? 1, frozenColumnCount: o.columns ?? 0 } }, fields: 'gridProperties(frozenRowCount,frozenColumnCount)' } });
          break;
        case 'widths': {
          const g = r();
          if (g.startColumnIndex === undefined) throw new Error('widths needs columns, such as A:D');
          requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: g.startColumnIndex, endIndex: g.endColumnIndex }, properties: { pixelSize: o.width ?? 140 }, fields: 'pixelSize' } });
          break;
        }
        case 'number_format': {
          const known = NUMBER_PATTERNS[String(o.pattern)] ?? (o.pattern ? { type: 'NUMBER', pattern: o.pattern } : undefined);
          if (!known) throw new Error('number_format needs pattern: currency, percent, integer, decimal, date, datetime or a custom pattern like 0.00');
          requests.push(repeatCell(r(), { numberFormat: known }, 'numberFormat'));
          break;
        }
        case 'bold': requests.push(repeatCell(r(), { textFormat: { bold: true } }, 'textFormat.bold')); break;
        case 'background': requests.push(repeatCell(r(), { backgroundColor: rgb(o.color) }, 'backgroundColor')); break;
        case 'conditional': {
          const when = String(o.when ?? '').toUpperCase();
          if (!CONDITIONS.includes(when)) throw new Error(`when must be one of ${CONDITIONS.join(', ')}`);
          const needs = ['BLANK', 'NOT_BLANK'].includes(when) ? 0 : when === 'NUMBER_BETWEEN' ? 2 : 1;
          if ((o.values?.length ?? 0) < needs) throw new Error(`${when} needs ${needs} value${needs === 1 ? '' : 's'} (for CUSTOM_FORMULA a formula such as =$B2>100)`);
          requests.push({ addConditionalFormatRule: { index: 0, rule: { ranges: [r()], booleanRule: { condition: { type: when, values: (o.values ?? []).map(v => ({ userEnteredValue: String(v) })) }, format: { backgroundColor: rgb(o.color ?? 'red'), ...(o.textColor ? { textFormat: { foregroundColor: rgb(o.textColor) } } : {}) } } } } });
          break;
        }
        case 'dropdown':
          if (!o.list?.length) throw new Error('dropdown needs list: ["Open","Done"]');
          requests.push({ setDataValidation: { range: r(), rule: { condition: { type: 'ONE_OF_LIST', values: o.list.map(v => ({ userEnteredValue: v })) }, showCustomUi: true, strict: true } } });
          break;
        case 'validate_number':
          requests.push({ setDataValidation: { range: r(), rule: { condition: { type: 'NUMBER_BETWEEN', values: [{ userEnteredValue: String(o.min ?? 0) }, { userEnteredValue: String(o.max ?? 1_000_000_000) }] }, strict: true } } });
          break;
        case 'filter': requests.push({ setBasicFilter: { filter: { range: r() } } }); break;
        case 'merge': requests.push({ mergeCells: { range: r(), mergeType: 'MERGE_ALL' } }); break;
        case 'note': requests.push({ updateCells: { range: r(), rows: [{ values: [{ note: o.text ?? '' }] }], fields: 'note' } }); break;
        case 'protect': requests.push({ addProtectedRange: { protectedRange: { range: r(), description: o.description ?? 'Protected by Xroga', warningOnly: o.warnOnly !== false } } }); break;
        case 'add_tab': requests.push({ addSheet: { properties: { title: o.tab ?? o.title ?? 'Sheet' } } }); break;
        case 'chart': {
          const g = r();
          if (g.startColumnIndex === undefined || g.endColumnIndex === undefined || g.startRowIndex === undefined) throw new Error('chart needs the data range with headers, such as A1:C10');
          const a = o.anchor ? gridRange(o.anchor, sheetId) : { sheetId, startRowIndex: 0, startColumnIndex: g.endColumnIndex + 1 };
          const c0 = g.startColumnIndex;
          const type = o.type ?? 'COLUMN';
          const domain = { domain: { sourceRange: { sources: [{ ...g, startColumnIndex: g.startColumnIndex, endColumnIndex: g.startColumnIndex + 1 }] } } };
          const series = Array.from({ length: g.endColumnIndex - g.startColumnIndex - 1 }, (_, k) => ({ series: { sourceRange: { sources: [{ ...g, startColumnIndex: c0 + 1 + k, endColumnIndex: c0 + 2 + k }] } }, targetAxis: 'LEFT_AXIS' }));
          if (!series.length) throw new Error('chart needs a label column and at least one number column');
          const spec = type === 'PIE'
            ? { title: o.title, pieChart: { legendPosition: 'RIGHT_LEGEND', ...domain, series: series[0]!.series } }
            : { title: o.title, basicChart: { chartType: type, legendPosition: 'BOTTOM_LEGEND', headerCount: 1, domains: [domain], series } };
          requests.push({ addChart: { chart: { spec, position: { overlayPosition: { anchorCell: { sheetId, rowIndex: a.startRowIndex ?? 0, columnIndex: a.startColumnIndex ?? 0 } } } } } });
          break;
        }
        case 'pivot': {
          const g = r();
          if (g.startColumnIndex === undefined || g.endColumnIndex === undefined || g.startRowIndex === undefined) throw new Error('pivot needs the data range with headers, such as A1:C100');
          if (!o.group?.length || !o.sum?.length) throw new Error('pivot needs group: ["A"] (columns to group by) and sum: ["C"] (columns to total); across is optional');
          // The API counts pivot columns from the first column of the source range.
          const offset = (c: string) => {
            const n = colIndex(String(c)) - g.startColumnIndex!;
            if (!/^[A-Za-z]{1,3}$/.test(String(c)) || n < 0 || n >= g.endColumnIndex! - g.startColumnIndex!) throw new Error(`column "${String(c)}" is not inside ${String(o.range)}`);
            return n;
          };
          const groups = (list: string[]) => list.map(c => ({ sourceColumnOffset: offset(c), showTotals: true, sortOrder: 'ASCENDING' }));
          const a = o.anchor ? gridRange(o.anchor, sheetId) : { sheetId, startRowIndex: 0, startColumnIndex: g.endColumnIndex + 1 };
          const pivotTable = { source: g, rows: groups(o.group), ...(o.across?.length ? { columns: groups(o.across) } : {}), values: o.sum.map(c => ({ sourceColumnOffset: offset(c), summarizeFunction: o.summarize ?? 'SUM' })) };
          requests.push({ updateCells: { rows: [{ values: [{ pivotTable }] }], start: { sheetId, rowIndex: a.startRowIndex ?? 0, columnIndex: a.startColumnIndex ?? 0 }, fields: 'pivotTable' } });
          break;
        }
        default: throw new Error(`unknown operation "${String((o as { op?: unknown }).op)}"`);
      }
    } catch (e) {
      throw new Error(`${at}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return requests;
}

export const SHEETS_REQUESTS_TOOL: AgentTool = {
  name: 'sheets_requests',
  source: 'agent',
  group: 'working',
  description:
    'Build the requests for ONE Google Sheets batchUpdate (send it with the connected Google Sheets app) from short operations on A1 ranges: header, freeze {rows,columns}, widths {range:"A:D",width}, number_format {pattern: currency|percent|integer|decimal|date|custom}, bold, background {color}, conditional {when: GREATER_THAN|LESS_THAN|EQUAL|TEXT_CONTAINS|BLANK|CUSTOM_FORMULA, values, color}, dropdown {list}, validate_number {min,max}, filter, merge, note {text}, protect {description}, add_tab {tab}, chart {range with headers, type COLUMN|BAR|LINE|PIE, anchor, title}, pivot {range with headers, group:["A"], sum:["C"], across, summarize, anchor}. sheetId is the tab\'s numeric id from the spreadsheet info. Checks every range and colour first. A whole formatting pass is one call.',
  parameters: {
    type: 'object',
    properties: {
      sheetId: { type: 'integer', minimum: 0 },
      operations: { type: 'array', maxItems: 200, items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] } },
    },
    required: ['sheetId', 'operations'],
    additionalProperties: false,
  },
};

export function runSheetsRequestsTool(args: { sheetId?: number; operations?: SheetsOp[] }): { text: string; isError: boolean } {
  try {
    if (!Number.isInteger(args.sheetId)) throw new Error('sheetId must be the number of the tab (0 for the first tab of a new spreadsheet)');
    if (!Array.isArray(args.operations) || !args.operations.length) throw new Error('operations must be a list');
    const requests = compileSheetsRequests(args.operations, args.sheetId!);
    return { text: `${requests.length} requests for one batchUpdate. Send exactly this as the requests of the update call, then read the changed range back once:\n${JSON.stringify({ requests })}`, isError: false };
  } catch (e) {
    return { text: `error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
  }
}
