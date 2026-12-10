// A real Excel chart in a written spreadsheet: the chart part (DrawingML chart), the drawing that places it on the sheet and the plan that says which cells it plots. The chart is live: it
// points at the sheet's own cells, so when the person edits a number the chart moves with it (a picture of a chart would not). Written against ECMA-376 part 1 (chart, spreadsheetDrawing);
// the first column is the categories, every other column of numbers is a series. Pure.
import type { Cell } from './office-write';

export type XlsxChartKind = 'column' | 'bar' | 'line' | 'pie';
export const XLSX_CHART_KINDS: readonly XlsxChartKind[] = ['column', 'bar', 'line', 'pie'];

export interface ChartPlan {
  kind: XlsxChartKind;
  title: string;
  /** 1-based first and last data row on the sheet. */
  firstRow: number;
  lastRow: number;
  /** Header row number when the sheet has one (series are named from it). */
  headerRow?: number;
  categories: Array<string>;
  series: Array<{ col: number; name: string; values: number[] }>;
  /** Column (0-based) where the drawing starts: one blank column after the data. */
  anchorCol: number;
}

const PALETTE = ['4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '264478', '9E480E', '636363', '997300'];
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const colLetters = (i: number): string => {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};
/** A sheet name as a formula reference: quoted, with a quote inside doubled. */
const sheetRef = (name: string): string => `'${name.replace(/'/g, "''")}'`;

/**
 * What the chart would plot, or why it cannot be made. The first column holds the categories; a column is a series when it holds at least one number and nothing that is not a number
 * (empty cells are gaps). Up to 255 data rows are plotted, so a very long table gives a readable chart, and a pie takes the first series only.
 */
export function chartPlan(sheet: { name: string; columns?: string[]; rows: Cell[][]; chart?: string; chartTitle?: string }): { plan: ChartPlan } | { reason: string } {
  const kind = sheet.chart as XlsxChartKind | undefined;
  if (!kind || !XLSX_CHART_KINDS.includes(kind)) return { reason: `chart must be one of ${XLSX_CHART_KINDS.join(', ')}` };
  const hasHeader = !!sheet.columns?.length;
  const data = sheet.rows.slice(0, 255);
  if (data.length < 1) return { reason: 'the sheet has no rows to chart' };
  const width = Math.max(sheet.columns?.length ?? 0, ...data.map(r => r.length));
  const series: ChartPlan['series'] = [];
  for (let c = 1; c < width; c++) {
    const cells = data.map(r => r[c]);
    const nums = cells.filter(v => typeof v === 'number' && Number.isFinite(v));
    const others = cells.filter(v => v !== null && v !== undefined && v !== '' && !(typeof v === 'number' && Number.isFinite(v)));
    if (nums.length && !others.length) series.push({ col: c, name: (hasHeader ? sheet.columns![c] : '') || `Series ${series.length + 1}`, values: cells.map(v => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)) });
  }
  if (!series.length) return { reason: 'no column after the first holds only numbers, so there is nothing to plot' };
  const used = kind === 'pie' ? series.slice(0, 1) : series.slice(0, 20);
  return {
    plan: {
      kind,
      title: (sheet.chartTitle ?? '').trim() || sheet.name,
      firstRow: hasHeader ? 2 : 1,
      lastRow: (hasHeader ? 2 : 1) + data.length - 1,
      ...(hasHeader ? { headerRow: 1 } : {}),
      categories: data.map(r => (r[0] === null || r[0] === undefined ? '' : String(r[0]))),
      series: used,
      anchorCol: width + 1,
    },
  };
}

function strCache(values: string[]): string {
  return `<c:strCache><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
}
function numCache(values: number[]): string {
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${values.length}"/>${values.map((v, i) => (Number.isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : '')).join('')}</c:numCache>`;
}

function seriesXml(plan: ChartPlan, sheetName: string, s: ChartPlan['series'][number], i: number): string {
  const ref = sheetRef(sheetName);
  const color = PALETTE[i % PALETTE.length]!;
  const tx = plan.headerRow
    ? `<c:tx><c:strRef><c:f>${esc(`${ref}!$${colLetters(s.col)}$${plan.headerRow}`)}</c:f>${strCache([s.name])}</c:strRef></c:tx>`
    : `<c:tx><c:v>${esc(s.name)}</c:v></c:tx>`;
  const cat = `<c:cat><c:strRef><c:f>${esc(`${ref}!$A$${plan.firstRow}:$A$${plan.lastRow}`)}</c:f>${strCache(plan.categories)}</c:strRef></c:cat>`;
  const val = `<c:val><c:numRef><c:f>${esc(`${ref}!$${colLetters(s.col)}$${plan.firstRow}:$${colLetters(s.col)}$${plan.lastRow}`)}</c:f>${numCache(s.values)}</c:numRef></c:val>`;
  const head = `<c:idx val="${i}"/><c:order val="${i}"/>${tx}`;
  if (plan.kind === 'line') {
    return `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr></c:marker>${cat}${val}<c:smooth val="0"/></c:ser>`;
  }
  if (plan.kind === 'pie') {
    const points = plan.categories.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${PALETTE[k % PALETTE.length]}"/></a:solidFill></c:spPr></c:dPt>`).join('');
    return `<c:ser>${head}${points}${cat}${val}</c:ser>`;
  }
  return `<c:ser>${head}<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>${cat}${val}</c:ser>`;
}

/** The chart part (xl/charts/chartN.xml). */
export function chartXml(plan: ChartPlan, sheetName: string): string {
  const sers = plan.series.map((s, i) => seriesXml(plan, sheetName, s, i)).join('');
  const horizontal = plan.kind === 'bar';
  let body: string;
  if (plan.kind === 'pie') {
    body = `<c:pieChart><c:varyColors val="1"/>${sers}<c:firstSliceAng val="0"/></c:pieChart>`;
  } else {
    const group =
      plan.kind === 'line'
        ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/><c:axId val="50010"/><c:axId val="50020"/></c:lineChart>`
        : `<c:barChart><c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${sers}<c:gapWidth val="100"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart>`;
    const catAx = `<c:catAx><c:axId val="50010"/><c:scaling><c:orientation val="${horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="50020"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
    const valAx = `<c:valAx><c:axId val="50020"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'b' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="50010"/><c:crosses val="${horizontal ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
    body = group + catAx + valAx;
  }
  const title = `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${esc(plan.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  const legend = plan.kind === 'pie' || plan.series.length > 1 ? '<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>' : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${body}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

/** The drawing part (xl/drawings/drawingN.xml) that puts the chart (relationship rId1) beside the data. */
export function drawingXml(plan: ChartPlan): string {
  const c0 = plan.anchorCol;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor><xdr:from><xdr:col>${c0}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c0 + 9}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>20</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart 1"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
}
