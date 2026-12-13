import { describe, expect, it } from 'vitest';
import { runDataOps } from '../data-ops';
import { excelDownloadUrl } from '../sheet-read';

describe('filter in and between', () => {
  const rows = [{ city: 'Lahore', due: '2026-01-05', n: '5' }, { city: 'Dubai', due: '2026-03-01', n: '50' }];
  it('takes a list, a range and year-first dates', () => {
    expect(runDataOps(rows, [{ op: 'filter', field: 'city', test: 'in', value: ['dubai'] as never }]).rows).toHaveLength(1);
    expect(runDataOps(rows, [{ op: 'filter', field: 'due', test: 'between', value: ['2026-01-01', '2026-01-31'] as never }]).rows[0]!.city).toBe('Lahore');
    expect(runDataOps(rows, [{ op: 'filter', field: 'due', test: 'gt', value: '2026-02-01' }]).rows[0]!.city).toBe('Dubai');
    expect(runDataOps(rows, [{ op: 'filter', field: 'n', test: 'gt', value: 6 }]).rows).toHaveLength(1);
  });
});

describe('personal OneDrive', () => {
  it('builds the download address for the layouts form', () => {
    expect(excelDownloadUrl('https://onedrive.live.com/personal/abc123/_layouts/15/Doc.aspx?sourcedoc=%7B11111111-2222-3333-4444-555555555555%7D&file=a.xlsx'))
      .toBe('https://onedrive.live.com/personal/abc123/_layouts/15/download.aspx?UniqueId=11111111-2222-3333-4444-555555555555');
  });
});
