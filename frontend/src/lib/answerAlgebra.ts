/**
 * Algebra, calculus and matrices, worked out in the reader's browser by nerdamer-prime (MIT). Only the
 * functions listed here can be named. An answer the engine cannot find is reported as such, and a value it
 * only estimated is marked as an estimate, never shown as exact.
 */
import { compileFormula } from './answerFormula';

const ALLOWED = new Set(['diff', 'integrate', 'defint', 'limit', 'sum', 'product', 'simplify', 'expand', 'factor', 'solve', 'solveequations',
  'matrix', 'vector', 'determinant', 'invert', 'transpose', 'dot', 'cross', 'sqrt', 'cbrt', 'abs', 'exp', 'log', 'ln', 'log10',
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'gcd', 'lcm', 'fact', 'mod', 'min', 'max',
  'partfrac', 'pfactor', 'laplace', 'ilt', 'mean', 'median', 'stdev', 'variance', 'round', 'floor', 'ceil']);

export interface AlgebraEngine {
  (source: string): { toString(): string; toTeX(): string; evaluate(): { text(format?: string): string } };
  solveEquations(equations: string[]): unknown;
  convertToLaTeX(source: string): string;
}

export async function loadAlgebra(): Promise<AlgebraEngine> {
  const loaded = await import('nerdamer-prime/all') as unknown as { default?: AlgebraEngine };
  return loaded.default ?? loaded as unknown as AlgebraEngine;
}

/** "[[1,2],[3,4]]" is how people write a matrix. */
const written = (source: string) => source.replace(/[×✕·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi')
  .replace(/\[\s*(\[[^[\]]*\](?:\s*,\s*\[[^[\]]*\])*)\s*\]/g, 'matrix($1)');

/** Split on commas that are not inside brackets. */
function parts(source: string): string[] {
  const out = [''];
  let depth = 0;
  for (const char of source) {
    if (char === '(' || char === '[') depth++;
    if (char === ')' || char === ']') depth--;
    if (char === ',' && !depth) out.push(''); else out[out.length - 1] += char;
  }
  return out.map(part => part.trim());
}

export function safeExpression(source: string): boolean {
  return source.length <= 300 && /^[\w\s+\-*/^=!.,()[\]]+$/.test(written(source))
    && (written(source).match(/[a-z_]\w*(?=\s*\()/gi) ?? []).every(name => ALLOWED.has(name.toLowerCase()));
}

export interface AlgebraAnswer {
  exact: string;
  decimal?: string;
  /** The value shown is a numerical estimate, not an exact form. */
  approximate?: boolean;
  /** The question and the answer as typeset maths, where they can be written that way. */
  asked?: string;
  tex?: string;
}

/** The engine writes an estimate as a fraction of two long whole numbers. */
const estimated = (text: string) => /\d{4,}\/\d{6,}|\d{6,}\/\d{4,}/.test(text);
const short = (text: string) => text.replace(/\d+\.\d+/g, digits => String(Number(Number(digits).toPrecision(10))));

function texOf(engine: AlgebraEngine, source: string): string | undefined {
  try {
    const matrix = /^matrix\(([\s\S]*)\)$/.exec(source);
    if (matrix) {
      const rows = parts(matrix[1]!);
      if (rows.every(row => /^\[[^[\]]*\]$/.test(row))) {
        return '\\begin{bmatrix}' + rows.map(row => parts(row.slice(1, -1)).map(cell => texOf(engine, cell) ?? cell).join(' & ')).join(' \\\\[4pt] ') + '\\end{bmatrix}';
      }
    }
    // The typesetter needs the multiplication in "5x" written out.
    return engine.convertToLaTeX(source.replace(/(\d)(?=[a-df-z(])/gi, '$1*'));
  } catch { return; }
}

/** The question as it would be written on paper. */
function askedTex(engine: AlgebraEngine, expression: string): string | undefined {
  const call = /^(\w+)\s*\(([\s\S]*)\)$/.exec(expression);
  const [name, args] = call ? [call[1]!, parts(call[2]!)] : ['', []];
  const of = (index: number) => texOf(engine, args[index]!);
  const wrapped = (inner: string | undefined, write: (tex: string) => string) => inner === undefined ? undefined : write(inner);
  const grouped = (tex: string) => '\\left(' + tex + '\\right)';
  switch (name) {
    case 'diff': return wrapped(of(0), f => '\\frac{d' + (args[2] ? '^{' + args[2] + '}' : '') + '}{d' + (args[1] || 'x') + (args[2] ? '^{' + args[2] + '}' : '') + '}' + grouped(f));
    case 'integrate': return wrapped(of(0), f => '\\int ' + f + '\\, d' + (args[1] || 'x'));
    case 'defint': return wrapped(of(0), f => '\\int_{' + of(1) + '}^{' + of(2) + '} ' + f + '\\, d' + (args[3] || 'x'));
    case 'solve': return args.filter(arg => arg.includes('=')).length > 1
      ? args.filter(arg => arg.includes('=')).map(arg => texOf(engine, arg) ?? arg).join(',\\quad ') : of(0);
    case 'determinant': return wrapped(of(0), m => '\\det ' + m);
    case 'invert': return wrapped(of(0), m => m + '^{-1}');
    case 'transpose': return wrapped(of(0), m => m + '^{T}');
    case 'simplify': case 'expand': case 'factor':
      return wrapped(of(0), f => '\\text{' + name[0]!.toUpperCase() + name.slice(1) + ' }' + grouped(f));
    default: return texOf(engine, expression);
  }
}

/**
 * A definite integral measured numerically. `pole` means the function grows without limit inside the range,
 * where the usual rule (value at the end minus value at the start) gives a number that is simply wrong.
 */
function measured(body: string, from: string, to: string, name: string): { value?: number; pole: boolean } {
  const f = compileFormula(body.replace(/(\d)([a-z(])/gi, '$1*$2'));
  const bound = (text: string) => compileFormula(text)?.({});
  let a: number | undefined, b: number | undefined;
  try { a = bound(from); b = bound(to); } catch { return { pole: false }; }
  if (!f || a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return { pole: false };
  const at = (x: number) => { try { const y = f({ [name]: x }); return Number.isFinite(y) ? y : undefined; } catch { return undefined; } };
  const width = b - a;
  // Look inside the range for the largest value, then close in on it.
  const samples = 4000;
  let peak = a + width / 2, high = 0;
  for (let i = 1; i < samples; i++) {
    const x = a + width * i / samples, y = at(x);
    if (y === undefined) { if (i > 40 && i < samples - 40) return { pole: true }; continue; }
    if (Math.abs(y) > high && i > 40 && i < samples - 40) { high = Math.abs(y); peak = x; }
  }
  let left = peak - width / samples, right = peak + width / samples;
  for (let i = 0; i < 80; i++) {
    const one = left + (right - left) / 3, two = right - (right - left) / 3;
    const first = at(one), second = at(two);
    if (first === undefined || second === undefined || Math.max(Math.abs(first), Math.abs(second)) > 1e9) return { pole: true };
    if (Math.abs(first) < Math.abs(second)) left = one; else right = two;
  }
  // Tanh-sinh quadrature copes with ends where the function is steep or undefined. Two step sizes must agree.
  const sum = (step: number) => {
    let total = 0;
    for (let k = -Math.ceil(4 / step); k <= Math.ceil(4 / step); k++) {
      const u = Math.PI / 2 * Math.sinh(k * step);
      const x: number = a! + width * (1 + Math.tanh(u)) / 2;
      const weight = Math.PI / 2 * Math.cosh(k * step) / Math.cosh(u) ** 2;
      if (x === a || x === b) continue;
      const y = at(x);
      if (y === undefined) return undefined;
      total += weight * y;
    }
    return total * step * width / 2;
  };
  const coarse = sum(1 / 32), fine = sum(1 / 64);
  const agreed = coarse !== undefined && fine !== undefined && Math.abs(coarse - fine) <= 1e-7 * Math.max(1, Math.abs(fine));
  return { pole: false, ...(agreed ? { value: fine } : {}) };
}

export function solveAlgebra(engine: AlgebraEngine, source: string): AlgebraAnswer | undefined {
  if (!safeExpression(source)) return;
  const expression = written(source).trim();
  try {
    const call = /^(\w+)\s*\(([\s\S]*)\)$/.exec(expression);
    const args = call ? parts(call[2]!) : [];
    const asked = askedTex(engine, expression);
    const withAsked = (answer: AlgebraAnswer): AlgebraAnswer => ({ ...answer, ...(asked ? { asked } : {}) });
    // Several equations at once are solved together.
    if (call?.[1] === 'solve' && args.filter(arg => arg.includes('=')).length > 1) {
      const pairs = engine.solveEquations(args.filter(arg => arg.includes('='))) as Array<[string, unknown]>;
      return pairs.length ? withAsked({
        exact: pairs.map(([name, value]) => name + ' = ' + String(value)).join(', '),
        tex: pairs.map(([name, value]) => name + ' = ' + (texOf(engine, String(value)) ?? String(value))).join(',\\quad '),
      }) : undefined;
    }
    const definite = call?.[1] === 'defint' ? measured(args[0]!, args[1] ?? '', args[2] ?? '', args[3] || 'x') : undefined;
    if (definite?.pole) return;
    const estimate = definite?.value === undefined ? undefined
      : withAsked({ exact: String(Number(definite.value.toPrecision(10))), approximate: true });
    let result: ReturnType<AlgebraEngine>;
    try { result = engine(expression); } catch { return estimate; }
    const raw = result.toString();
    if (!raw || /^(?:integrate|defint|limit|solve)\(/.test(raw) || /undefined|NaN|log\(-/.test(raw)) return estimate;
    const list = /^\[([\s\S]*)\]$/.exec(raw);
    const items = list ? parts(list[1]!) : [raw];
    if (!items[0]) return;
    if (estimated(raw)) {
      const values = items.map(item => short(engine(item).evaluate().text('decimals')));
      return withAsked({ exact: list ? '{' + values.join(', ') + '}' : values[0]!, approximate: true });
    }
    // A list of roots is written as a set.
    const exact = raw.replace(/^\[(.*)\]$/, '{$1}').replace(/,(?=\S)/g, ', ');
    const decimal = /\d\/\d|\^\(|sqrt|pi\b|\be\b|erf|log/.test(exact) && !list ? result.evaluate().text('decimals') : undefined;
    const each = items.map(item => /^matrix\(/.test(item) ? texOf(engine, item) : engine(item).toTeX());
    const tex = each.some(item => !item) ? undefined : list ? '\\left\\{' + each.join(',\\ ') + '\\right\\}' : each[0];
    return withAsked({
      exact,
      ...(tex ? { tex: tex.replace(/vmatrix/g, 'bmatrix') } : {}),
      ...(decimal && decimal !== exact && /^-?\d+(?:\.\d+)?$/.test(decimal) ? { decimal: short(decimal) } : {}),
    });
  } catch { return; }
}
