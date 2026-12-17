import { describe, expect, it } from 'vitest';
import { runWriteGrid, validateGrid, type GridCall } from '../grid-write';

const record = (fail?: (n: number) => boolean) => {
  const log: string[] = [];
  const call: GridCall = async (tool, input) => {
    log.push(`${tool}:${String(input.text ?? input.keys).replace('\n', '↵')}`);
    return fail?.(log.length) ? { ok: false, text: 'error INTERCEPTED' } : { ok: true, text: '' };
  };
  return { log, call };
};

describe('write_grid', () => {
  it('types cell by cell with Tab and Enter and returns to the start column', async () => {
    const { log, call } = record();
    const r = await runWriteGrid({ cell: 'B2', rows: [['a', 1], ['', '=SUM(C2)']] }, call);
    expect(r.ok).toBe(true);
    expect(log).toEqual(['type:B2↵', 'type:a', 'press:Tab', 'type:1', 'press:Enter', 'press:Home', 'press:ArrowRight', 'press:Tab', 'type:=SUM(C2)', 'press:Enter']);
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
