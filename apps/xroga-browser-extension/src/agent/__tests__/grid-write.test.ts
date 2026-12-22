import { describe, expect, it } from 'vitest';
import { runWriteGrid, validateGrid, type GridCall } from '../grid-write';

const record = (fail?: (n: number) => boolean) => {
  const log: string[] = [];
  const call: GridCall = async (tool, input) => {
    log.push(`${tool}:${String(input.text ?? input.keys).replace(/\n/g, '↵').replace(/\t/g, '⇥')}`);
    return fail?.(log.length) ? { ok: false, text: 'error INTERCEPTED' } : { ok: true, text: '' };
  };
  return { log, call };
};

describe('write_grid', () => {
  it('types a block of rows in one call from the Name Box, and the next block from its own start cell', async () => {
    const { log, call } = record();
    const rows = Array.from({ length: 12 }, (_, i) => [`r${i + 1}`, i + 1]);
    const r = await runWriteGrid({ cell: 'B2', rows }, call);
    expect(r.ok).toBe(true);
    expect(log).toHaveLength(4);
    expect(log[0]).toBe('type:B2↵');
    expect(log[1]).toBe(`type:${rows.slice(0, 10).map(x => x.join('⇥')).join('↵')}↵`);
    expect(log[2]).toBe('type:B12↵');
    expect(log[3]).toBe('type:r11⇥11↵r12⇥12↵');
  });

  it('falls back to one cell at a time when the grid does not take a block (a field per cell)', async () => {
    const { log, call } = record(n => n === 2);
    const r = await runWriteGrid({ cell: 'B2', rows: [['a', 1], ['', '=SUM(C2)']] }, call);
    expect(r.ok).toBe(true);
    expect(log).toEqual(['type:B2↵', 'type:a⇥1↵⇥=SUM(C2)↵', 'type:B2↵', 'type:a', 'press:Tab', 'type:1', 'press:Enter', 'press:Home', 'press:ArrowRight', 'press:Tab', 'type:=SUM(C2)', 'press:Enter']);
  });

  it('stops at the first failure and says where', async () => {
    const { log, call } = record(n => n === 3);
    const r = await runWriteGrid({ rows: [['a', 'b', 'c']] }, call);
    expect(r.ok).toBe(false);
    expect(r.text).toContain('row 1, column 2');
    expect(log).toHaveLength(3);
  });

  it('refuses a shape it cannot write', () => {
    expect(validateGrid({ rows: [] })).toBeTruthy();
    expect(validateGrid({ rows: [['a']], cell: 'x' })).toBeTruthy();
    expect(validateGrid({ rows: [['a']], cell: 'A1' })).toBeNull();
  });
});
