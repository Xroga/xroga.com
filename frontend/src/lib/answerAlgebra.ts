/**
 * Exact algebra, calculus and matrices, worked out in the reader's browser by nerdamer (Apache-2.0). Only the
 * functions listed here can be named, and an answer the engine cannot find is reported as such, never guessed.
 */
const ALLOWED = new Set(['diff', 'integrate', 'defint', 'limit', 'sum', 'product', 'simplify', 'expand', 'factor', 'solve', 'solveequations',
  'matrix', 'vector', 'determinant', 'invert', 'transpose', 'dot', 'cross', 'sqrt', 'cbrt', 'abs', 'exp', 'log', 'ln', 'log10',
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'gcd', 'lcm', 'fact', 'mod', 'min', 'max',
  'partfrac', 'pfactor', 'laplace', 'ilt', 'mean', 'median', 'stdev', 'variance', 'round', 'floor', 'ceil']);

export interface AlgebraEngine {
  (source: string): { toString(): string; evaluate(): { text(format?: string): string } };
  solveEquations(equations: string[]): { toString(): string };
}

export async function loadAlgebra(): Promise<AlgebraEngine> {
  const loaded = await import('nerdamer') as unknown as { default?: AlgebraEngine };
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

export interface AlgebraAnswer { exact: string; decimal?: string }

export function solveAlgebra(engine: AlgebraEngine, source: string): AlgebraAnswer | undefined {
  if (!safeExpression(source)) return;
  let expression = written(source).trim();
  try {
    const call = /^(\w+)\s*\(([\s\S]*)\)$/.exec(expression);
    const args = call ? parts(call[2]!) : [];
    // Several equations at once are solved together.
    if (call?.[1] === 'solve' && args.filter(arg => arg.includes('=')).length > 1) {
      const found = engine.solveEquations(args.filter(arg => arg.includes('='))).toString().replace(/=>/g, '=').replace(/[{}]|^\[|\]$/g, '');
      return found ? { exact: found } : undefined;
    }
    // A definite integral may be written with its limits first.
    if (call?.[1] === 'defint' && args.length === 4 && /^[a-z]$/i.test(args[3]!)) expression = 'defint(' + [args[0], args[3], args[1], args[2]].join(',') + ')';
    const result = engine(expression);
    const exact = result.toString();
    if (!exact || /^(?:integrate|defint|limit|solve)\(/.test(exact) || /undefined|NaN/.test(exact)) return;
    const decimal = /\d\/\d|\^\(|sqrt|pi\b|\be\b/.test(exact) ? result.evaluate().text('decimals') : undefined;
    return { exact, ...(decimal && decimal !== exact && /^-?\d+(?:\.\d+)?$/.test(decimal) ? { decimal: String(Number(Number(decimal).toPrecision(10))) } : {}) };
  } catch { return; }
}
