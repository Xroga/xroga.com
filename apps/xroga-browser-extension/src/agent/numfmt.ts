// How a number looks in a sheet, from its Excel format code: 0.25 shown as 25%, 1200 as $1,200.00. Written here for what the sheet SHOWS, so the agent and the person
// read the same value. The subset SheetJS's SSF and Univer's number formatter both cover for everyday sheets: sections (positive;negative;zero), decimals, thousands
// separators, percent, quoted text, currency symbols and colours. Dates have their own path. A code with fractions, scientific notation or an elapsed-time part is
// not guessed at: the raw value is kept.

/** Built-in format ids that are not General and not dates. */
const BUILTIN: Record<number, string> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%',
  37: '#,##0;(#,##0)', 38: '#,##0;(#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;(#,##0.00)',
};
export const builtinNumberFormat = (id: number): string | undefined => BUILTIN[id];

function pieces(section: string): { prefix: string; suffix: string; core: string } {
  // Quoted text and escaped characters become literals; colours and conditions are dropped; [$€-407] keeps its symbol.
  let out = '';
  for (let i = 0; i < section.length; i++) {
    const ch = section[i]!;
    if (ch === '"') { const j = section.indexOf('"', i + 1); const lit = section.slice(i + 1, j < 0 ? undefined : j); out += lit.replace(/[0#?.,%]/g, m => `\u0001${m}`); i = j < 0 ? section.length : j; }
    else if (ch === '\\' || ch === '_' ) { if (ch === '\\' && i + 1 < section.length) out += section[i + 1]!.replace(/[0#?.,%]/g, m => `\u0001${m}`); i++; }
    else if (ch === '*') i++;
    else if (ch === '[') {
      const j = section.indexOf(']', i);
      const inner = section.slice(i + 1, j < 0 ? undefined : j);
      const sym = /^\$([^-\]]*)/.exec(inner);
      if (sym) out += sym[1]!;
      i = j < 0 ? section.length : j;
    } else out += ch;
  }
  const first = out.search(/[0#?]/);
  if (first < 0) return { prefix: out, suffix: '', core: '' };
  let last = first;
  for (let i = first; i < out.length; i++) if (/[0#?.,%]/.test(out[i]!) && out[i - 1] !== '\u0001') last = i;
  return { prefix: out.slice(0, first).replace(/\u0001/g, ''), core: out.slice(first, last + 1), suffix: out.slice(last + 1).replace(/\u0001/g, '') };
}

/** The text a cell with this format shows for the number, or undefined when the format is General or one that is not guessed at. */
export function formatNumber(value: number, code: string): string | undefined {
  if (!Number.isFinite(value) || !code || /^general$/i.test(code.trim())) return undefined;
  if (/[eE][+-]|\?\/|\d\/\d|\[(h|m|s)+\]|@/i.test(code.replace(/"[^"]*"/g, ''))) return undefined;
  const sections = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const negative = value < 0 || Object.is(value, -0);
  let section = sections[0]!;
  if (negative && sections[1] !== undefined) section = sections[1];
  else if (value === 0 && sections[2] !== undefined) section = sections[2];
  const { prefix, suffix, core } = pieces(section);
  if (!core) return sections.length > 1 && prefix ? prefix : undefined;
  const hasPercent = core.includes('%') || suffix.includes('%');
  const withCommas = core.replace(/%/g, '');
  // Commas after the last digit placeholder each divide by a thousand.
  const scale = withCommas.match(/,+$/)?.[0].length ?? 0;
  const numeric = scale ? withCommas.slice(0, -scale) : withCommas;
  const dot = numeric.indexOf('.');
  const decimals = dot < 0 ? 0 : (numeric.slice(dot + 1).match(/[0#?]/g) ?? []).length;
  const minDecimals = dot < 0 ? 0 : (numeric.slice(dot + 1).match(/0/g) ?? []).length;
  const thousands = /,/.test(numeric.slice(0, dot < 0 ? undefined : dot)) && /[0#]/.test(numeric);
  let n = Math.abs(value) * (hasPercent ? 100 : 1) / 1000 ** scale;
  const useSign = negative && sections.length < 2;
  let body = n.toFixed(decimals);
  if (decimals > minDecimals) body = body.replace(new RegExp(`0{1,${decimals - minDecimals}}$`), '').replace(/\.$/, '');
  let [int, frac] = body.split('.') as [string, string | undefined];
  const intZeros = (numeric.slice(0, dot < 0 ? undefined : dot).match(/0/g) ?? []).length;
  int = int.padStart(intZeros, '0');
  if (thousands) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  n = 0;
  const shown = `${int}${frac ? `.${frac}` : ''}`;
  return `${useSign ? '-' : ''}${prefix}${shown}${hasPercent && !suffix.includes('%') ? '%' : ''}${suffix}`;
}
