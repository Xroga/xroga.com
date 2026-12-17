import { describe, expect, it } from 'vitest';
import { compileSheetsRequests } from '../sheets-requests';

describe('pivot', () => {
  it('counts columns from the start of the source range', () => {
    const [q] = compileSheetsRequests([{ op: 'pivot', range: 'B1:D9', group: ['B'], sum: ['D'], anchor: 'F1' }], 3) as any[];
    expect(q.updateCells.start).toEqual({ sheetId: 3, rowIndex: 0, columnIndex: 5 });
    expect(q.updateCells.rows[0].values[0].pivotTable.values).toEqual([{ sourceColumnOffset: 2, summarizeFunction: 'SUM' }]);
  });
  it('refuses a column outside the data', () => {
    expect(() => compileSheetsRequests([{ op: 'pivot', range: 'A1:B9', group: ['A'], sum: ['C'] }], 0)).toThrow(/not inside/);
  });
});
