import { describe, expect, it } from 'vitest';
import { runDataOps } from '../data-ops';
import { sameShown, verifyGrid } from '../grid-write';

describe('read-back verification', () => {
  it('accepts formatting, rejects a different value or an error', () => {
    expect(sameShown('5200', '$5,200.00')).toBe(true);
    expect(sameShown('0.16', '16%')).toBe(true);
    expect(sameShown('=A1+1', '7')).toBe(true);
    expect(sameShown('=A1/0', '#DIV/0!')).toBe(false);
    expect(sameShown('Rent', 'Ren')).toBe(false);
  });
  it('names the wrong cell', async () => {
    const read = async (range: string) => { expect(range).toBe('B2:C3'); return 'read_sheet\n1| Rent,1200\n2| Food,9'; };
    const text = await verifyGrid([['Rent', 1200], ['Food', 900]], 2, 2, read, 0);
    expect(text).toContain('C3 wrote "900" shows "9"');
    expect(text).not.toContain('B2 wrote');
  });
  it('stays quiet when the tab cannot be read', async () => {
    expect(await verifyGrid([['a']], 1, 1, async () => null, 0)).toBeNull();
  });
});

describe('reconcile', () => {
  it('matches by key and never guesses between two records', () => {
    const r = runDataOps([{ id: '1', total: '10' }, { id: '2', total: '5' }, { id: '3', total: '1' }], [{ op: 'reconcile', by: 'id', with: [{ id: '1', total: '10.0' }, { id: '2', total: '6' }, { id: '3', total: '1' }, { id: '3', total: '2' }, { id: '4', total: '8' }] }]);
    expect(r.rows.map(x => x.match_status)).toEqual(['match', 'differs', 'ambiguous', 'only_other']);
  });
});
