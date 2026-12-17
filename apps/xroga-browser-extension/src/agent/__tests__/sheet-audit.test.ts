import { describe, expect, it } from 'vitest';
import type { SheetData } from '../office-read';
import { auditSheets, formulaShape } from '../sheet-audit';
import { runDataOps } from '../data-ops';
import { runWriteGrid } from '../grid-write';

const sheet = (rows: string[][], formulas: Array<[string, number, number, string]>): SheetData => ({
  name: 'S', hidden: false, columns: 3, rowCount: rows.length,
  rows: rows.map((cells, i) => ({ n: i + 1, cells })),
  formulas: formulas.map(([ref, row, col, text]) => ({ ref, row, col, text })),
});

describe('sheet audit', () => {
  it('sees filled-down formulas as one shape', () => {
    expect(formulaShape('A2*$B$1', 2, 2)).toBe(formulaShape('A3*$B$1', 3, 2));
  });
  it('finds a typed number among formulas and a short total', () => {
    const s = sheet([['q', 'p', 'line'], ['2', '5', '10'], ['3', '4', '99'], ['4', '2', '8'], ['', '', '109']], [['C2', 2, 2, 'A2*B2'], ['C4', 4, 2, 'A4*B4'], ['C5', 5, 2, 'SUM(C2:C3)']]);
    expect(auditSheets([s]).map(f => `${f.cell} ${f.kind}`)).toEqual(['C3 typed-over-formula', 'C5 short-total']);
  });
  it('is quiet on a sound sheet', () => {
    expect(auditSheets([sheet([['n'], ['1'], ['2'], ['3']], [['A4', 4, 0, 'SUM(A2:A3)']])])).toEqual([]);
  });
});

describe('totals and joins', () => {
  it('sums per group and joins by key', () => {
    const g = runDataOps([{ r: 'n', a: '1' }, { r: 'n', a: '2.5' }], [{ op: 'group', by: 'r', fields: ['a'] }]);
    expect(g.groups![0]).toMatchObject({ a_sum: 3.5, a_avg: 1.75, count: 2 });
    const j = runDataOps([{ id: '1' }, { id: '2' }], [{ op: 'join', by: 'id', with: [{ id: '1', city: 'Lahore' }] }]);
    expect(j.rows).toEqual([{ id: '1', city: 'Lahore' }, { id: '2' }]);
  });
});

describe('write_grid keeps existing data', () => {
  it('refuses, then writes when overwrite is given', async () => {
    let typed = 0;
    const call = async () => { typed++; return { ok: true, text: '' }; };
    const read = async () => 'read_sheet\n1| Rent';
    const refused = await runWriteGrid({ cell: 'A1', rows: [['Food']] }, call, read);
    expect([refused.ok, typed]).toEqual([false, 0]);
    expect((await runWriteGrid({ cell: 'A1', rows: [['Food']], overwrite: true }, call, async () => null)).ok).toBe(true);
  });
});
