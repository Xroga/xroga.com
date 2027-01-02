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

// A sheet of 3 columns and 3 rows: at its edge Tab and Enter do not move, as in the recording of 2026-12-26.
const boundedSheet = (columns = 3, lines = 3) => {
  const cells = Array.from({ length: lines }, () => Array.from({ length: columns }, () => ''));
  let r = 0, c = 0, home = 0;
  const call: GridCall = async (tool, input) => {
    if (input.target) {
      const [, letter, num] = /^([A-Z])(\d+)/.exec(String(input.text))!;
      const nc = letter!.charCodeAt(0) - 65, nr = Number(num) - 1;
      if (nr < lines && nc < columns) { r = nr; c = home = nc; }
    } else if (tool === 'type') {
      for (const part of String(input.text).split(/([\t\n])/)) {
        if (part === '\t') c = Math.min(c + 1, columns - 1);
        else if (part === '\n') { r = Math.min(r + 1, lines - 1); c = home; }
        else if (part) cells[r]![c] = part;
      }
    }
    return { ok: true, text: '' };
  };
  const readBack = async (range: string) => {
    const [, from, first, to, last] = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range)!;
    const got = cells.slice(Number(first) - 1, Number(last)).map(row => row.slice(from!.charCodeAt(0) - 65, to!.charCodeAt(0) - 64));
    while (got.length && got.at(-1)!.every(v => !v)) got.pop();
    return `Tab, ${got.length || 1} lines, CSV\n${got.map((row, i) => `${i + 1}| ${row.join(',')}`).join('\n') || '1| '}`;
  };
  return { cells, call, readBack };
};

describe('write_grid checks itself in a sheet', () => {
  const rows = Array.from({ length: 30 }, (_, i) => [`n${i}`, `m${i}`, `p${i}`]);

  it('stops after the first block when the start column leaves no room, instead of typing over one cell all run', async () => {
    const sheet = boundedSheet(3, 40);
    let typed = 0;
    const r = await runWriteGrid({ cell: 'C1', rows }, async (t, i) => { typed++; return sheet.call(t, i); }, sheet.readBack);
    expect(r.ok).toBe(false);
    expect(r.text).toContain('did not land');
    expect(typed).toBeLessThanOrEqual(2);
  }, 20_000);

  it('stops at the bottom of the grid and says where to go on', async () => {
    const sheet = boundedSheet(3, 5);
    const r = await runWriteGrid({ cell: 'A1', rows }, sheet.call, sheet.readBack);
    expect(r.ok).toBe(false);
    expect(r.text).toContain('overwrite true, cell A6 and the rows not yet written (25 of 30)');
  }, 20_000);

  it('with no start cell writes below the data, never at the cursor', async () => {
    const sheet = boundedSheet(3, 40);
    sheet.cells[0] = ['Name', 'Mail', 'Phone'];
    const r = await runWriteGrid({ rows: rows.slice(0, 2) }, sheet.call, sheet.readBack);
    expect(r.ok).toBe(true);
    expect(sheet.cells[1]).toEqual(rows[0]);
    expect(sheet.cells[2]).toEqual(rows[1]);
  });
});

describe('a Name Box with no label', () => {
  it('is found by its id and typed into', async () => {
    const calls: Array<{ tool: string; input: Record<string, unknown> }> = [];
    const r = await runWriteGrid({ cell: 'A1', rows: [['a']] }, async (tool, input) => {
      calls.push({ tool, input });
      if (tool === 'find') return { ok: true, text: '[gq7] textbox "" = "A1"' };
      const target = input.target as { role?: string } | undefined;
      return target?.role ? { ok: false, text: 'error NO_MATCH' } : { ok: true, text: 'typed' };
    });
    expect(r.ok).toBe(true);
    // The old address is selected in the box first, so the new one replaces it instead of joining it.
    expect(calls.map(c => c.tool).join()).toContain('find,press,type');
    expect(calls.find(c => c.tool === 'press')?.input).toMatchObject({ target: { ref: 'gq7' }, keys: 'Mod+a' });
  });
});
