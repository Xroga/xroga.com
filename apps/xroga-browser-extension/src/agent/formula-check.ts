// Formula check for `make_document` spreadsheets: the formulas the agent wrote are calculated here, on the device, with a small deterministic evaluator, so the
// answer says what each formula RESULTS in (and which ones divide by zero, point at nothing or run in a circle), not only that it was written. Written fresh for
// Xroga; the ideas (dependency-driven evaluation, cycle detection, typed errors, "unknown function = not verified, never assumed right") follow what spreadsheet engines do.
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

const ERR = { div: '#DIV/0!', ref: '#REF!', value: '#VALUE!', name: '#NAME?', cycle: 'circular reference' } as const;
class SheetError extends Error {}
class Unchecked extends Error {}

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
function colIndex(s: string): number {
  let n = 0;
  for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op'; v: string };
function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|"((?:[^"]|"")*)"|((?:'[^']+'|[A-Za-z_][\w.]*)!)?\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![\w(])|([A-Za-z_][\w.]*)(?=\()|(TRUE|FALSE)\b|(<=|>=|<>|[-+*\/^&=<>(),%:]))/gy;
  let m: RegExpExecArray | null;
  let last = 0;
  src = src.trim();
  while (last < src.length && (m = (re.lastIndex = last, re.exec(src)))) {
    last = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].replace(/""/g, '"') });
    else if (m[4] !== undefined) out.push({ t: 'ref', v: `${m[3] ?? ''}|${m[4]}|${m[5]}|${m[6] ?? ''}|${m[7] ?? ''}` });
    else if (m[8] !== undefined) out.push({ t: 'id', v: m[8].toUpperCase() });
    else if (m[9] !== undefined) out.push({ t: 'num', v: m[9] === 'TRUE' ? '1' : '0' });
    else out.push({ t: 'op', v: m[10]! });
  }
  if (last < src.length) throw new Unchecked(`cannot read "${src.slice(last, last + 12)}"`);
  return out;
}

export function checkFormulas(sheets: CheckSheet[]): FormulaResult[] {
  const byName = new Map(sheets.map(s => [s.name.toLowerCase(), s]));
  const grid = (s: CheckSheet): unknown[][] => (s.columns ? [s.columns, ...s.rows] : s.rows);
  const cache = new Map<string, CellValue>();
  const busy = new Set<string>();

  const raw = (s: CheckSheet, r: number, c: number): unknown => grid(s)[r]?.[c];
  const isFormula = (v: unknown): v is string => typeof v === 'string' && v.startsWith('=') && v.length > 1;

  function value(s: CheckSheet, r: number, c: number): CellValue {
    const key = `${s.name}|${r}|${c}`;
    if (cache.has(key)) return cache.get(key)!;
    const v = raw(s, r, c);
    if (!isFormula(v)) {
      const out = v === undefined || v === '' ? null : typeof v === 'number' || typeof v === 'boolean' ? v : String(v);
      return out;
    }
    if (busy.has(key)) throw new SheetError(ERR.cycle);
    busy.add(key);
    try {
      const res = evaluate(s, v.slice(1));
      cache.set(key, res);
      return res;
    } finally {
      busy.delete(key);
    }
  }

  function evaluate(s: CheckSheet, src: string): CellValue {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const eat = (v?: string) => {
      const t = toks[p];
      if (!t || (v !== undefined && t.v !== v)) throw new Unchecked('unexpected formula shape');
      p++;
      return t;
    };
    const num = (v: CellValue): number => {
      if (v === null) return 0;
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      const n = Number(v);
      if (v.trim() === '' || !Number.isFinite(n)) throw new SheetError(ERR.value);
      return n;
    };
    type Arg = CellValue | CellValue[];
    const flat = (a: Arg[]): CellValue[] => a.flatMap(x => (Array.isArray(x) ? x : [x]));
    const nums = (a: Arg[]): number[] =>
      a.flatMap(x => (Array.isArray(x) ? x.filter(v => typeof v === 'number') as number[] : [num(x)]));
    const scalar = (a: Arg): CellValue => (Array.isArray(a) ? (a.length === 1 ? a[0]! : (() => { throw new SheetError(ERR.value); })()) : a);

    function refValue(parts: string): Arg {
      const [sheetPart, c1, r1, c2, r2] = parts.split('|');
      let target = s;
      if (sheetPart) {
        const nm = sheetPart.slice(0, -1).replace(/^'|'$/g, '').toLowerCase();
        const t = byName.get(nm);
        if (!t) throw new SheetError(ERR.ref);
        target = t;
      }
      const row1 = Number(r1) - 1;
      const col1 = colIndex(c1!);
      if (!c2) return value(target, row1, col1);
      const row2 = Number(r2) - 1;
      const col2 = colIndex(c2);
      const out: CellValue[] = [];
      for (let r = Math.min(row1, row2); r <= Math.max(row1, row2); r++)
        for (let c = Math.min(col1, col2); c <= Math.max(col1, col2); c++) out.push(value(target, r, c));
      return out;
    }

    function call(name: string, args: Arg[]): CellValue {
      switch (name) {
        case 'SUM': return nums(args).reduce((a, b) => a + b, 0);
        case 'PRODUCT': return nums(args).reduce((a, b) => a * b, 1);
        case 'AVERAGE': { const n = nums(args); if (!n.length) throw new SheetError(ERR.div); return n.reduce((a, b) => a + b, 0) / n.length; }
        case 'MIN': { const n = nums(args); return n.length ? Math.min(...n) : 0; }
        case 'MAX': { const n = nums(args); return n.length ? Math.max(...n) : 0; }
        case 'COUNT': return flat(args).filter(v => typeof v === 'number').length;
        case 'COUNTA': return flat(args).filter(v => v !== null && v !== '').length;
        case 'MEDIAN': { const n = nums(args).sort((a, b) => a - b); if (!n.length) throw new SheetError(ERR.value); const m = n.length >> 1; return n.length % 2 ? n[m]! : (n[m - 1]! + n[m]!) / 2; }
        case 'ABS': return Math.abs(num(scalar(args[0]!)));
        case 'ROUND': { const f = 10 ** num(scalar(args[1] ?? 0)); return Math.round((num(scalar(args[0]!)) + Number.EPSILON) * f) / f; }
        case 'IF': return scalar(args[0]!) && scalar(args[0]!) !== 0 ? scalar(args[1] ?? true) : scalar(args[2] ?? false);
        case 'AND': return flat(args).every(v => !!v);
        case 'OR': return flat(args).some(v => !!v);
        case 'NOT': return !scalar(args[0]!);
        case 'CONCATENATE': case 'CONCAT': return flat(args).map(v => (v ?? '')).join('');
        case 'LEN': return String(scalar(args[0]!) ?? '').length;
        default: throw new Unchecked(`${name} is not calculated here`);
      }
    }

    function atom(): Arg {
      const t = eat();
      if (t.t === 'num') return Number(t.v);
      if (t.t === 'str') return t.v;
      if (t.t === 'ref') return refValue(t.v);
      if (t.t === 'op' && t.v === '(') { const v = expr(); eat(')'); return v; }
      if (t.t === 'op' && t.v === '-') return -num(scalar(atom()));
      if (t.t === 'op' && t.v === '+') return scalar(atom());
      if (t.t === 'id') {
        eat('(');
        const args: Arg[] = [];
        if (peek()?.v !== ')') {
          if (t.v === 'IFERROR') {
            let v: Arg;
            try { v = expr(); } catch (e) { if (!(e instanceof SheetError)) throw e; skipTo(); v = null; eat(','); return expr_after_iferror(); }
            eat(','); expr(); eat(')'); return v;
          }
          do { args.push(expr()); } while (peek()?.v === ',' && eat(','));
        }
        eat(')');
        return call(t.v, args);
      }
      throw new Unchecked('unexpected formula shape');
    }
    // IFERROR(x, fallback): on an error, skip the rest of x up to its comma at depth 0, then read the fallback.
    function skipTo() { let d = 0; while (p < toks.length) { const v = toks[p]!.v; if (v === '(') d++; else if (v === ')') { if (d === 0) return; d--; } else if (v === ',' && d === 0) return; p++; } }
    function expr_after_iferror(): Arg { const v = expr(); eat(')'); return v; }

    function pct(): Arg { let v = atom(); while (peek()?.v === '%') { eat('%'); v = num(scalar(v)) / 100; } return v; }
    function pow(): Arg { let v = pct(); while (peek()?.v === '^') { eat('^'); v = num(scalar(v)) ** num(scalar(pct())); } return v; }
    function mul(): Arg {
      let v = pow();
      while (peek()?.v === '*' || peek()?.v === '/') {
        const op = eat().v;
        const r = num(scalar(pow()));
        if (op === '/' && r === 0) throw new SheetError(ERR.div);
        v = op === '*' ? num(scalar(v)) * r : num(scalar(v)) / r;
      }
      return v;
    }
    function add(): Arg { let v = mul(); while (peek()?.v === '+' || peek()?.v === '-') { const op = eat().v; const r = num(scalar(mul())); v = op === '+' ? num(scalar(v)) + r : num(scalar(v)) - r; } return v; }
    function cat(): Arg { let v = add(); while (peek()?.v === '&') { eat('&'); v = `${scalar(v) ?? ''}${scalar(add()) ?? ''}`; } return v; }
    function expr(): Arg {
      let v = cat();
      while (peek() && ['=', '<', '>', '<=', '>=', '<>'].includes(peek()!.v)) {
        const op = eat().v;
        const a = scalar(v), b = scalar(cat());
        const x = typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : num(a) - num(b);
        v = op === '=' ? x === 0 : op === '<>' ? x !== 0 : op === '<' ? x < 0 : op === '>' ? x > 0 : op === '<=' ? x <= 0 : x >= 0;
      }
      return v;
    }
    const result = expr();
    if (p < toks.length) throw new Unchecked('unexpected formula shape');
    return scalar(result);
  }

  const out: FormulaResult[] = [];
  for (const s of sheets) {
    grid(s).forEach((row, r) =>
      row.forEach((v, c) => {
        if (!isFormula(v)) return;
        const base = { sheet: s.name, cell: `${colName(c)}${r + 1}`, formula: v };
        try {
          out.push({ ...base, value: value(s, r, c) });
        } catch (e) {
          if (e instanceof Unchecked) out.push({ ...base, value: null, unchecked: e.message });
          else if (e instanceof SheetError) out.push({ ...base, value: null, error: e.message });
          else out.push({ ...base, value: null, unchecked: 'could not be calculated' });
        }
      }),
    );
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
