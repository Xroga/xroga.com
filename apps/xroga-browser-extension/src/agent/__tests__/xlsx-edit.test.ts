import { describe, expect, it } from 'vitest';
import { xlsxBytes } from '../office-write';
import { ZipFile } from '../zip-read';
import { editXlsx, setCell } from '../xlsx-edit';

describe('edit_xlsx', () => {
  const make = () => xlsxBytes([{ name: 'Budget', columns: ['Item', 'Amount'], rows: [['Rent', 1200], ['Food', 400]], chart: 'column', formulas: true }]);

  it('changes cells and keeps the chart and every other part byte for byte', async () => {
    const original = await make();
    const before = new ZipFile(original);
    const { bytes, edited, appended, kept } = await editXlsx(original, [{ sheet: 'Budget', cell: 'B2', value: 1300 }, { sheet: 'budget', cell: 'C1', value: 'Note' }, { sheet: 'Budget', cell: 'B5', formula: '=SUM(B2:B3)' }], [{ sheet: 'Budget', rows: [['Gym', 50]] }]);
    expect([edited, appended]).toEqual([3, 1]);
    const after = new ZipFile(bytes);
    const charts = before.entries.filter(e => /chart|drawing/i.test(e.name) && !e.isDirectory).map(e => e.name);
    expect(charts.length).toBeGreaterThan(0);
    for (const name of charts) expect(await after.text(name)).toBe(await before.text(name));
    expect(kept).toBeGreaterThan(3);
    const sheet = (await after.text('xl/worksheets/sheet1.xml'))!;
    expect(sheet).toContain('<v>1300</v>');
    expect(sheet).toContain('Note');
    expect(sheet).toContain('<f>SUM(B2:B3)</f>');
    expect(sheet).toMatch(/<row r="6">.*Gym.*<v>50<\/v>/);
    expect((await after.text('xl/workbook.xml'))).toContain('fullCalcOnLoad="1"');
    expect((await before.text('xl/workbook.xml'))).not.toContain('fullCalcOnLoad');
  });

  it('keeps the style of an edited cell and orders new cells and rows', () => {
    const xml = '<worksheet><sheetData><row r="2"><c r="A2" s="4"><v>1</v></c><c r="C2"><v>3</v></c></row><row r="5"><c r="A5"><v>9</v></c></row></sheetData></worksheet>';
    let x = setCell(xml, 'A2', { value: 7 });
    expect(x).toContain('<c r="A2" s="4"><v>7</v></c>');
    x = setCell(x, 'B2', { value: 'mid' });
    expect(x.indexOf('r="B2"')).toBeGreaterThan(x.indexOf('r="A2"'));
    expect(x.indexOf('r="B2"')).toBeLessThan(x.indexOf('r="C2"'));
    x = setCell(x, 'A3', { value: 1 });
    expect(x.indexOf('<row r="3">')).toBeGreaterThan(x.indexOf('<row r="2">'));
    expect(x.indexOf('<row r="3">')).toBeLessThan(x.indexOf('<row r="5">'));
  });

  it('refuses what it cannot edit safely and names the problem', async () => {
    await expect(editXlsx(await make(), [{ sheet: 'Nope', cell: 'A1', value: 1 }])).rejects.toThrow(/no sheet named "Nope"/);
    await expect(editXlsx(await make(), [{ sheet: 'Budget', cell: 'bad', value: 1 }])).rejects.toThrow(/not a cell address/);
    expect(() => setCell('<sheetData><row r="1"><c r="A1"><f t="shared" ref="A1:A5" si="0">B1</f></c></row></sheetData>', 'A1', { value: 1 })).toThrow(/shared formula/);
  });

  it('calculates the formulas of the edited workbook and names a broken one', async () => {
    const good = await editXlsx(await make(), [{ sheet: 'Budget', cell: 'B5', formula: '=SUM(B2:B3)' }]);
    expect(good.formulas).toContain('= 1600');
    expect((await editXlsx(await make(), [{ sheet: 'Budget', cell: 'B2', value: 1 }])).changes).toEqual(['Budget!B2: 1200 -> 1']);
    const bad = await editXlsx(await make(), [{ sheet: 'Budget', cell: 'C2', formula: '=B2/0' }]);
    expect(bad.formulas).toContain('WRONG');
    expect(bad.formulas).toContain('C2');
  });
});
