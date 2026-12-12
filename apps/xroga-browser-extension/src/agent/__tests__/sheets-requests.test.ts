import { describe, expect, it } from 'vitest';
import { compileSheetsRequests, gridRange, runSheetsRequestsTool } from '../sheets-requests';

describe('sheets requests compiler', () => {
  it('reads A1 ranges like the API does (half-open, zero-based)', () => {
    expect(gridRange('A1:C10', 5)).toEqual({ sheetId: 5, startColumnIndex: 0, endColumnIndex: 3, startRowIndex: 0, endRowIndex: 10 });
    expect(gridRange('Budget!B:B', 0)).toEqual({ sheetId: 0, startColumnIndex: 1, endColumnIndex: 2 });
    expect(gridRange('2:5', 0)).toEqual({ sheetId: 0, startRowIndex: 1, endRowIndex: 5 });
    expect(() => gridRange('nonsense here', 0)).toThrow(/A1 range/);
  });
  it('compiles a formatting pass into one batch of requests', () => {
    const r = compileSheetsRequests([
      { op: 'header' }, { op: 'freeze', rows: 1 }, { op: 'widths', range: 'A:C', width: 120 }, { op: 'number_format', range: 'B2:B20', pattern: 'currency' },
      { op: 'conditional', range: 'B2:B20', when: 'GREATER_THAN', values: [1000], color: 'red' }, { op: 'dropdown', range: 'C2:C20', list: ['Open', 'Done'] },
      { op: 'chart', range: 'A1:B20', type: 'COLUMN', title: 'Spend', anchor: 'E2' }, { op: 'filter', range: 'A1:C20' }, { op: 'protect', range: 'A1:C1' },
    ], 3) as Array<Record<string, unknown>>;
    expect(r.map(x => Object.keys(x)[0])).toEqual(['repeatCell', 'updateSheetProperties', 'updateDimensionProperties', 'repeatCell', 'addConditionalFormatRule', 'setDataValidation', 'addChart', 'setBasicFilter', 'addProtectedRange']);
    expect(JSON.stringify(r[5])).toContain('ONE_OF_LIST');
    expect(JSON.stringify(r[6])).toContain('"columnIndex":4');
  });
  it('names the bad operation instead of sending a broken request', () => {
    expect(() => compileSheetsRequests([{ op: 'bold', range: 'A1' }, { op: 'background', range: 'A1', color: 'pinkish' }], 0)).toThrow(/operation 2.*not a colour/);
    expect(() => compileSheetsRequests([{ op: 'conditional', range: 'A1:A5', when: 'GREATER_THAN' }], 0)).toThrow(/needs 1 value/);
    expect(runSheetsRequestsTool({ operations: [{ op: 'bold', range: 'A1' }] }).isError).toBe(true);
    expect(runSheetsRequestsTool({ sheetId: 0, operations: [{ op: 'bold', range: 'A1' }] }).text).toContain('"requests"');
  });
});
