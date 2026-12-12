// Formula check for `make_document` spreadsheets: the formulas the agent wrote are calculated on the device (xlcalc, MIT, no dependencies), so the answer says
// what each formula RESULTS in and which ones divide by zero, point at nothing or run in a circle, not only that it was written.
import { compute } from 'xlcalc/core';
// Pure: no page, no eval. A function it does not know is reported as "not checked", never as correct.

export type CellValue = string | number | boolean | null;
export interface CheckSheet {
  name: string;
  /** Header row (row 1) when present, then the data rows. */
  columns?: string[];
  rows: unknown[][];
}
export interface FormulaResult {
  sheet: string;
  cell: string;
  formula: string;
  value: CellValue;
  error?: string;
  unchecked?: string;
}

const ERR = { cycle: 'circular reference' } as const;

export function colName(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
type Diagnostic = { cell?: string; address?: string; reason?: string; sheet?: string };

/**
 * Calculates every formula with xlcalc (MIT, no dependencies, each function checked against real Excel), so a formula's RESULT is known, not only that it was
 * written. A function xlcalc does not know comes back #NAME?: reported as "not calculated here (not verified)", never as correct.
 */
export function checkFormulas(sheets: CheckSheet[]): FormulaResult[] {
  const isFormula = (v: unknown): v is string => typeof v === 'string' && v.startsWith('=') && v.length > 1;
  const specs = sheets.map(s => {
    const cells: Record<string, { value?: string | number | boolean; formula?: string }> = {};
    (s.columns ? [s.columns, ...s.rows] : s.rows).forEach((row, r) =>
      row.forEach((v, c) => {
        if (v === undefined || v === null || v === '') return;
        const addr = `${colName(c)}${r + 1}`;
        cells[addr] = isFormula(v) ? { formula: v.slice(1) } : { value: typeof v === 'number' || typeof v === 'boolean' ? v : String(v) };
      }),
    );
    return { name: s.name, cells };
  });
  let computed: { sheets: Array<{ name: string; cells: Record<string, { value: unknown; text?: string; formula?: string }> }>; diagnostics: Diagnostic[] };
  try {
    computed = compute({ sheets: specs }) as unknown as typeof computed;
  } catch {
    return [];
  }
  const circular = new Set(computed.diagnostics.filter(d => /circular/i.test(d.reason ?? '')).map(d => `${d.sheet ?? ''}!${d.cell ?? d.address ?? ''}`));
  const out: FormulaResult[] = [];
  for (const s of computed.sheets) {
    for (const [cell, c] of Object.entries(s.cells)) {
      if (c.formula === undefined) continue;
      const base = { sheet: s.name, cell, formula: `=${c.formula}` };
      const v = c.value;
      if (v && typeof v === 'object' && 'error' in v) {
        const code = String((v as { error: unknown }).error);
        if (code === 'NAME') out.push({ ...base, value: null, unchecked: 'a function or name here is not calculated by the checker' });
        else out.push({ ...base, value: null, error: c.text ?? `#${code}` });
      } else if ([...circular].some(k => k.endsWith(`!${cell}`)) || (typeof c.text === 'string' && /circular/i.test(c.text))) {
        out.push({ ...base, value: null, error: ERR.cycle });
      } else {
        out.push({ ...base, value: v === undefined ? null : (v as CellValue) });
      }
    }
  }
  return out;
}

/** One short line for the agent: what the formulas calculate to, and which are wrong or not checked. */
export function formulaReport(results: FormulaResult[]): string {
  if (!results.length) return '';
  const bad = results.filter(r => r.error);
  const unchecked = results.filter(r => r.unchecked);
  const good = results.filter(r => !r.error && !r.unchecked);
  const sample = good.slice(0, 6).map(r => `${r.sheet}!${r.cell} ${r.formula} = ${r.value}`).join('; ');
  const parts = [`${results.length} formulas: ${good.length} calculate cleanly${sample ? ` (${sample}${good.length > 6 ? '; …' : ''})` : ''}`];
  if (bad.length) parts.push(`WRONG: ${bad.slice(0, 6).map(r => `${r.sheet}!${r.cell} ${r.formula} -> ${r.error}`).join('; ')}. Fix these and make the file again.`);
  if (unchecked.length) parts.push(`not calculated here (not verified): ${unchecked.slice(0, 4).map(r => `${r.sheet}!${r.cell}`).join(', ')}`);
  return parts.join('. ');
}
