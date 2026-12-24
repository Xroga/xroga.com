import { describe, expect, it } from 'vitest';
import { builtinNumberFormat, formatNumber } from '../numfmt';

describe('number formats as a sheet shows them', () => {
  it('percent, decimals, thousands', () => {
    expect(formatNumber(0.25, builtinNumberFormat(9)!)).toBe('25%');
    expect(formatNumber(0.1234, builtinNumberFormat(10)!)).toBe('12.34%');
    expect(formatNumber(1234.5, '#,##0.00')).toBe('1,234.50');
    expect(formatNumber(1234567, '#,##0')).toBe('1,234,567');
    expect(formatNumber(7, '000')).toBe('007');
    expect(formatNumber(3.14159, '0.00')).toBe('3.14');
    expect(formatNumber(2.5, '0.0#')).toBe('2.5');
  });
  it('currency symbols, quoted text, negatives and zero sections', () => {
    expect(formatNumber(1200, '"$"#,##0.00')).toBe('$1,200.00');
    expect(formatNumber(1200, '[$€-407] #,##0.00')).toBe('€ 1,200.00');
    expect(formatNumber(-5, '#,##0;(#,##0)')).toBe('(5)');
    expect(formatNumber(-5, '0.00')).toBe('-5.00');
    expect(formatNumber(0, '0;-0;"nil"')).toBe('nil');
    expect(formatNumber(15, '0 "units"')).toBe('15 units');
    expect(formatNumber(1500000, '0.0,,"M"')).toBe('1.5M');
  });
  it('leaves General, text, fractions and scientific alone', () => {
    expect(formatNumber(5, 'General')).toBeUndefined();
    expect(formatNumber(5, '@')).toBeUndefined();
    expect(formatNumber(0.5, '# ?/?')).toBeUndefined();
    expect(formatNumber(12345, '0.00E+00')).toBeUndefined();
  });
});

import { readXlsx } from '../office-read';
import { xlsxBytes } from '../office-write';
import { ZipFile } from '../zip-read';

describe('reading a saved workbook', () => {
  it('shows a percentage and an amount as the sheet does, with the stored number beside', async () => {
    const bytes = await xlsxBytes([{ name: 'S', rows: [['Rate', 'Cost'], [0.25, 1200.5]], formats: { 0: '0%', 1: 'currency' } }]);
    const sheets = await readXlsx(new ZipFile(bytes));
    const row = sheets[0]!.rows.find(r => r.n === 2)!.cells;
    expect(row[0]).toBe('25% [0.25]');
    expect(row[1]).toMatch(/1,200\.50 \[1200\.5\]/);
  });
});
