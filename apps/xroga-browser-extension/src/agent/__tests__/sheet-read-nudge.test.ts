import { describe, expect, it } from 'vitest';
import type { Result } from '@src/browser-control';
import { Guards } from '../guards';

const ok = { ok: true, text: 'cells' } as unknown as Result;

describe('the repeated sheet read nudge', () => {
  it('stays quiet for the first read, names the loop at the second, and says it again every second read after', () => {
    const g = new Guards();
    const said = [1, 2, 3, 4, 5, 6].map(n => g.record('read_sheet', { trace: `C${n}` }, ok, false).nudge);
    expect(said[0]).toBeUndefined();
    expect(said[1]).toMatch(/read this sheet 2 times/);
    expect(said[2]).toBeUndefined();
    expect(said[3]).toMatch(/read this sheet 4 times/);
    expect(said[5]).toMatch(/read this sheet 6 times/);
  });
  it('starts over after the sheet is changed', () => {
    const g = new Guards();
    g.record('read_sheet', { trace: 'A0' }, ok, false);
    g.record('write_grid', {}, ok, false);
    expect(g.record('read_sheet', { trace: 'B0' }, ok, false).nudge).toBeUndefined();
  });
  it('never stops the run: no finish flag', () => {
    const g = new Guards();
    for (let i = 0; i < 8; i++) expect(g.record('read_sheet', { trace: `D${i}` }, ok, false).finish).toBeUndefined();
  });
});
