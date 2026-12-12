import { describe, expect, it } from 'vitest';
import { SheetGuard, runSheetGuardTool } from '../sheet-guard';

describe('sheet guard', () => {
  it('finds formula errors, gaps and shifted rows', () => {
    const g = new SheetGuard();
    const r = g.verify('Budget!A1:C4', [['Item', 'Amount', 'Note'], ['Rent', 1200, ''], ['', 'Food', 400], ['Total', '#REF!', '']], { requireFilled: [1] });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/formula errors in 1 cells: B4 #REF!/);
  });
  it('flags rows shifted right', () => {
    const g = new SheetGuard();
    const rows = [['', 'a', 'b'], ['', 'c', 'd'], ['x', 'y', 'z']];
    expect(g.verify('S!A1:C3', rows).text).toMatch(/2 rows look shifted/);
  });
  it('detects changes outside the intended range and gives the restore values', () => {
    const g = new SheetGuard();
    g.snapshot('S!A1:B3', [['a', 'b'], ['c', 'd'], ['e', 'f']]);
    const after = [['a', 'CHANGED'], ['NEW', 'x'], ['e', 'f']];
    const r = g.verify('S!A1:B3', after, { intended: 'S!A2:A2' });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/B1 was "b" and is now "CHANGED"/);
    expect(r.text).not.toMatch(/A2 was/);
    expect(g.restore().text).toContain('[["a","b"],["c","d"],["e","f"]]');
    expect(g.restore().ok).toBe(false);
  });
  it('says Verified only when clean, through the tool entry', () => {
    const g = new SheetGuard();
    expect(runSheetGuardTool(g, { action: 'verify', range: 'S!A1:B2', values: [['a', 1], ['b', 2]] }).text).toMatch(/^Verified/);
    expect(runSheetGuardTool(g, { action: 'verify', values: [] }).isError).toBe(true);
  });
});
