import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chartPlan, chartXml, drawingXml } from '../xlsx-chart';
import { xlsxBytes } from '../office-write';
import { readXlsx } from '../office-read';
import { ZipFile } from '../zip-read';
import { normalizeDocument } from '../document-tool';

const SALES = { name: 'Q1 sales', columns: ['Region', 'Units', 'Revenue'], rows: [['North', 120, 540], ['South', 98, 441], ['East', 143, 700.7], ['West', 77, null]] };

describe('xlsx chart plan', () => {
  it('plots every number column against the first, named from the header', () => {
    const made = chartPlan({ ...SALES, chart: 'column' });
    if (!('plan' in made)) throw new Error(made.reason);
    expect(made.plan.series.map(s => s.name)).toEqual(['Units', 'Revenue']);
    expect(made.plan.firstRow).toBe(2);
    expect(made.plan.lastRow).toBe(5);
    expect(made.plan.categories).toEqual(['North', 'South', 'East', 'West']);
    expect(made.plan.anchorCol).toBe(4);
  });
  it('takes only the first series for a pie, and skips a column that holds text or formulas', () => {
    const pie = chartPlan({ ...SALES, chart: 'pie' });
    expect('plan' in pie && pie.plan.series.length).toBe(1);
    const mixed = chartPlan({ name: 'M', columns: ['k', 'a', 'b'], rows: [['x', 1, 'n/a'], ['y', 2, '=A1']], chart: 'line' });
    if (!('plan' in mixed)) throw new Error(mixed.reason);
    expect(mixed.plan.series.map(s => s.name)).toEqual(['a']);
  });
  it('says why there is nothing to chart', () => {
    expect(chartPlan({ name: 'T', rows: [['a', 'b']], chart: 'bar' })).toHaveProperty('reason');
    expect(chartPlan({ name: 'T', rows: [], chart: 'bar' })).toHaveProperty('reason');
    expect(chartPlan({ name: 'T', rows: [[1, 2]], chart: 'donut' })).toHaveProperty('reason');
  });
  it('names series Series n and starts at row 1 when there is no header', () => {
    const made = chartPlan({ name: 'T', rows: [['a', 1], ['b', 2]], chart: 'bar' });
    if (!('plan' in made)) throw new Error(made.reason);
    expect(made.plan.firstRow).toBe(1);
    expect(made.plan.headerRow).toBeUndefined();
    expect(made.plan.series[0]!.name).toBe('Series 1');
  });
});

describe('xlsx chart parts', () => {
  it('points the series at the sheet cells, with the sheet name quoted', () => {
    const made = chartPlan({ ...SALES, chart: 'column', chartTitle: 'Units & revenue' });
    if (!('plan' in made)) throw new Error(made.reason);
    const xml = chartXml(made.plan, "Q1 sales");
    expect(xml).toContain("<c:f>'Q1 sales'!$B$1</c:f>");
    expect(xml).toContain("<c:f>'Q1 sales'!$A$2:$A$5</c:f>");
    expect(xml).toContain("<c:f>'Q1 sales'!$C$2:$C$5</c:f>");
    expect(xml).toContain('Units &amp; revenue');
    expect(xml).toContain('<c:barDir val="col"/>');
    expect(drawingXml(made.plan)).toContain('<xdr:col>4</xdr:col>');
  });
  it('writes the right chart element per kind', () => {
    const plan = (chart: string) => {
      const m = chartPlan({ ...SALES, chart });
      if (!('plan' in m)) throw new Error(m.reason);
      return chartXml(m.plan, 'S');
    };
    expect(plan('bar')).toContain('<c:barDir val="bar"/>');
    expect(plan('line')).toContain('<c:lineChart>');
    expect(plan('pie')).toContain('<c:pieChart>');
    expect(plan('pie')).not.toContain('<c:catAx>');
  });
});

describe('workbook with a chart', () => {
  it('writes the chart, drawing and relationships, still reads back as a sheet, and ties them together', async () => {
    const bytes = await xlsxBytes([{ ...SALES, chart: 'column' }, { name: 'Plain', rows: [[1, 2]] }]);
    const out = process.env.XROGA_OFFICE_OUT;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'chart-workbook.xlsx'), bytes);
    }
    const zip = new ZipFile(bytes);
    const types = (await zip.text('[Content_Types].xml'))!;
    expect(types).toContain('/xl/charts/chart1.xml');
    expect(types).toContain('/xl/drawings/drawing1.xml');
    expect(await zip.text('xl/charts/chart1.xml')).toContain('<c:barChart>');
    expect(await zip.text('xl/drawings/_rels/drawing1.xml.rels')).toContain('../charts/chart1.xml');
    expect(await zip.text('xl/worksheets/_rels/sheet1.xml.rels')).toContain('../drawings/drawing1.xml');
    expect(await zip.text('xl/worksheets/_rels/sheet2.xml.rels')).toBeUndefined();
    const sheet1 = (await zip.text('xl/worksheets/sheet1.xml'))!;
    expect(sheet1).toContain('<drawing r:id="rId1"/>');
    expect(sheet1.indexOf('<pageMargins')).toBeLessThan(sheet1.indexOf('<drawing'));
    expect(await zip.text('xl/worksheets/sheet2.xml')).not.toContain('<drawing');
    const sheets = await readXlsx(zip);
    expect(sheets.map(s => s.name)).toEqual(['Q1 sales', 'Plain']);
    expect(sheets[0]!.rows[1]!.cells.slice(0, 2)).toEqual(['North', '120']);
  });
  it('is asked for through make_document and says what it charted, or why not', () => {
    const request = (r: ReturnType<typeof normalizeDocument>) => {
      if (!r.ok) throw new Error(r.errors.join('; '));
      return r.request;
    };
    const ok = request(normalizeDocument({ format: 'xlsx', sheets: [{ ...SALES, chart: 'line' }] }));
    expect(ok.sheets[0]?.chart).toBe('line');
    expect(ok.notes.join(' ')).toContain('live line chart of Units, Revenue');
    const none = request(normalizeDocument({ format: 'xlsx', sheets: [{ name: 'T', rows: [['a', 'b']], chart: 'bar' }] }));
    expect(none.notes.join(' ')).toContain('has no chart');
    const bad = normalizeDocument({ format: 'xlsx', sheets: [{ name: 'T', rows: [['a', 1]], chart: 'radar' }] });
    expect(JSON.stringify(bad)).toContain('chart must be one of');
  });
});
