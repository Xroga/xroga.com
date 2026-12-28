import { describe, expect, it } from 'vitest';
import { runDataOps } from '../data-ops';

const rows = [
  { Company: 'Pine Cafe', Email: '', Website: 'pinecafe.test', Score: 50 },
  { Company: 'Orbit Labs Ltd', Email: 'Hello@OrbitLabs.test', Website: 'orbitlabs.test', Score: 31 },
  { Company: 'Orbit Labs', Email: 'hello@orbitlabs.test', Website: '', Score: 20 },
  { Company: 'The Pine', Email: 'hi@pinecafe.test', Website: 'https://www.pinecafe.test/', Score: 62 },
  { Company: 'Pine (new)', Email: 'hi+x@pinecafe.test', Website: '', Score: 7 },
  { Company: 'Solo', Email: '', Website: '', Score: 1 },
  { Company: 'Other', Email: '', Website: '', Score: 2 },
];

describe('one company written in different ways', () => {
  it('groups rows that share any identifying field, through a chain too, and totals over the whole group', () => {
    const { groups } = runDataOps(rows, [{ op: 'group', by: ['Website', 'Email', 'Company'], any: true, fields: ['Score'] }]);
    expect(groups).toHaveLength(4);
    expect(groups!.find(g => g.Company === 'Pine Cafe')).toMatchObject({ count: 3, Score_max: 62 });
    expect(groups!.find(g => g.Company === 'Orbit Labs Ltd')).toMatchObject({ count: 2, Score_max: 31 });
  });

  it('dedupes the same way, says which rows were one, and never joins rows on an empty field', () => {
    const out = runDataOps(rows, [{ op: 'dedupe', by: ['Website', 'Email'], any: true }]);
    expect(out.rows.map(r => r.Company)).toEqual(['Pine Cafe', 'Orbit Labs Ltd', 'Solo', 'Other']);
    expect(out.notes.join(' ')).toContain('is row 1');
  });

  it('says how many there are when an exact dedupe on several fields left the same company twice', () => {
    const out = runDataOps(rows, [{ op: 'dedupe', by: ['Company', 'Website', 'Email'] }]);
    expect(out.notes.join(' ')).toMatch(/they are 4 distinct ones.*"any": true/);
    expect(runDataOps(rows, [{ op: 'dedupe', by: ['Website', 'Email'], any: true }]).notes.join(' ')).not.toContain('distinct ones');
  });

  it('keeps the exact group as it was', () => {
    expect(runDataOps(rows, [{ op: 'group', by: 'Email' }]).groups).toHaveLength(5);
  });
});
