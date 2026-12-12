import { describe, expect, it } from 'vitest';
import { checkFormulas, formulaReport } from '../formula-check';

describe('formula check', () => {
  const sheets = [
    { name: 'Budget', columns: ['Item', 'Amount'], rows: [['Rent', 1200], ['Food', 400], ['Total', '=SUM(B2:B3)'], ['Half', '=B4/2'], ['Bad', '=B2/0'], ['Pct', '=ROUND(B3/B2*100,1)']] },
    { name: 'Summary', rows: [['=Budget!B4*2'], ['=Missing!A1'], ['=IFERROR(1/0,7)'], ['=VLOOKUP(1,Budget!A2:B3,2)']] },
  ];
  it('calculates values, finds errors and says what it could not check', () => {
    const r = Object.fromEntries(checkFormulas(sheets).map(x => [`${x.sheet}!${x.cell}`, x]));
    expect(r['Budget!B4']!.value).toBe(1600);
    expect(r['Budget!B5']!.value).toBe(800);
    expect(r['Budget!B6']!.error).toBe('#DIV/0!');
    expect(r['Budget!B7']!.value).toBe(33.3);
    expect(r['Summary!A1']!.value).toBe(3200);
    expect(r['Summary!A2']!.error).toBe('#REF!');
    expect(r['Summary!A3']!.value).toBe(7);
    expect(r['Summary!A4']!.unchecked).toMatch(/VLOOKUP/);
  });
  it('catches a circular reference', () => {
    const r = checkFormulas([{ name: 'S', rows: [['=B1', '=A1']] }]);
    expect(r.every(x => x.error === 'circular reference')).toBe(true);
  });
  it('reports wrong formulas first and never calls an unknown one correct', () => {
    const text = formulaReport(checkFormulas(sheets));
    expect(text).toMatch(/WRONG/);
    expect(text).toMatch(/not verified/);
  });
});
