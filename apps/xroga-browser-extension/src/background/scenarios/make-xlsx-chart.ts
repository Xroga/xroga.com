// A spreadsheet with a live Excel chart made in the real extension from a live Wikipedia API answer: the workbook is packed by the browser's own CompressionStream, the chart, the drawing and
// their relationships are found in the zip, and the series point at the sheet's own cells. The sheet is read back with the extension's reader.
import { makeDocumentBytes, normalizeDocument } from '../../agent/document-tool';
import { readXlsx } from '../../agent/office-read';
import { ZipFile } from '../../agent/zip-read';
import { defineScenario, outcome } from './registry';

const API = 'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=lighthouse&srlimit=8&format=json&origin=*';

defineScenario({
  id: 'S6-make-xlsx-chart',
  set: 'C',
  title: 'a spreadsheet made from live data carries a live Excel chart that points at its own cells',
  covers: 'make_document xlsx with chart: the chart and drawing parts, their relationships and content types, the series ranges, the pie that takes one series, and the sheet read back',
  async run() {
    const answer = (await (await fetch(API)).json()) as { query: { search: Array<{ title: string; wordcount: number; size: number }> } };
    const found = answer.query.search;
    const rows = found.map(r => [r.title, r.wordcount, r.size]);
    const made = normalizeDocument({ format: 'xlsx', title: 'Lighthouse articles', sheets: [{ name: 'Articles', columns: ['Title', 'Words', 'Bytes'], rows, chart: 'column', chartTitle: 'Lighthouse articles by size' }, { name: 'Share', columns: ['Title', 'Words'], rows: rows.map(r => [r[0], r[1]]), chart: 'pie' }] });
    if (!made.ok) throw new Error(made.errors.join('; '));
    const bytes = await makeDocumentBytes(made.request);
    const zip = new ZipFile(bytes);
    const chart1 = (await zip.text('xl/charts/chart1.xml')) ?? '';
    const chart2 = (await zip.text('xl/charts/chart2.xml')) ?? '';
    const types = (await zip.text('[Content_Types].xml')) ?? '';
    const sheets = await readXlsx(zip);
    const last = found.length + 1;
    const checks: Record<string, boolean> = {
      rows: found.length >= 4,
      parts: !!(await zip.text('xl/drawings/drawing1.xml')) && !!(await zip.text('xl/drawings/drawing2.xml')),
      rels: /chart1\.xml/.test((await zip.text('xl/drawings/_rels/drawing1.xml.rels')) ?? '') && /drawing2\.xml/.test((await zip.text('xl/worksheets/_rels/sheet2.xml.rels')) ?? ''),
      types: types.includes('/xl/charts/chart1.xml') && types.includes('drawingml.chart+xml'),
      columnSeries: chart1.includes('<c:barChart>') && chart1.includes(`'Articles'!$B$2:$B$${last}`) && chart1.includes(`'Articles'!$C$2:$C$${last}`) && chart1.includes('Lighthouse articles by size'),
      categories: chart1.includes(`'Articles'!$A$2:$A$${last}`) && chart1.includes(found[0]!.title.replace(/&/g, '&amp;')),
      pie: chart2.includes('<c:pieChart>') && !chart2.includes('$C$') && (chart2.match(/<c:ser>/g) ?? []).length === 1,
      readBack: sheets.length === 2 && sheets[0]!.rows[1]!.cells[0] === found[0]!.title,
    };
    return outcome(
      'the workbook made from live data holds a column chart and a pie chart that point at the sheet cells, and reads back',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), notes: made.request.notes, size: bytes.length }),
      Object.values(checks).every(Boolean),
    );
  },
});
