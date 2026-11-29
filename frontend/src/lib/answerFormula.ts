/**
 * A small, closed arithmetic language for calculators written in an answer. It is parsed and evaluated here,
 * never passed to eval or Function, and knows only numbers, named inputs and a fixed list of functions.
 */
type Token = { kind: 'num'; value: number } | { kind: 'name'; value: string } | { kind: 'op'; value: string };

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, pow: Math.pow,
};

function tokenize(source: string): Token[] | undefined {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(i));
    if (number) { tokens.push({ kind: 'num', value: Number(number[0]) }); i += number[0].length; continue; }
    const name = /^[a-z_][a-z0-9_]*/i.exec(source.slice(i));
    if (name) { tokens.push({ kind: 'name', value: name[0].toLowerCase() }); i += name[0].length; continue; }
    if ('+-*/^%(),'.includes(ch)) { tokens.push({ kind: 'op', value: ch }); i++; continue; }
    return undefined;
  }
  return tokens.length <= 400 ? tokens : undefined;
}

/** Parses once; the returned function evaluates with the current values. Undefined when the formula is not valid. */
export function compileFormula(source: string): ((values: Record<string, number>) => number) | undefined {
  const tokens = tokenize(source);
  if (!tokens?.length) return;
  let at = 0;
  type Node = (values: Record<string, number>) => number;
  const peek = () => tokens[at];
  const take = (value: string) => { const token = peek(); if (token?.kind === 'op' && token.value === value) { at++; return true; } return false; };
  const expression = (depth: number): Node => {
    if (depth > 60) throw new Error('too deep');
    let left = term(depth);
    for (;;) {
      if (take('+')) { const l = left, r = term(depth); left = v => l(v) + r(v); }
      else if (take('-')) { const l = left, r = term(depth); left = v => l(v) - r(v); }
      else return left;
    }
  };
  const term = (depth: number): Node => {
    let left = unary(depth);
    for (;;) {
      if (take('*')) { const l = left, r = unary(depth); left = v => l(v) * r(v); }
      else if (take('/')) { const l = left, r = unary(depth); left = v => l(v) / r(v); }
      else if (take('%')) { const l = left, r = unary(depth); left = v => l(v) % r(v); }
      else return left;
    }
  };
  const unary = (depth: number): Node => {
    if (take('-')) { const inner = unary(depth + 1); return v => -inner(v); }
    if (take('+')) return unary(depth + 1);
    return power(depth);
  };
  const power = (depth: number): Node => {
    const base = primary(depth);
    if (take('^')) { const exponent = unary(depth + 1); return v => base(v) ** exponent(v); }
    return base;
  };
  const primary = (depth: number): Node => {
    const token = tokens[at++];
    if (!token) throw new Error('end');
    if (token.kind === 'num') { const value = token.value; return () => value; }
    if (token.kind === 'op' && token.value === '(') { const inner = expression(depth + 1); if (!take(')')) throw new Error(')'); return inner; }
    if (token.kind === 'name') {
      if (take('(')) {
        const fn = Object.hasOwn(FUNCTIONS, token.value) ? FUNCTIONS[token.value]! : undefined;
        if (!fn) throw new Error('function');
        const args: Node[] = [];
        if (!take(')')) { do args.push(expression(depth + 1)); while (take(',')); if (!take(')')) throw new Error(')'); }
        return v => fn(...args.map(arg => arg(v)));
      }
      const name = token.value;
      return v => { if (!Object.hasOwn(v, name)) throw new Error('unknown ' + name); return v[name]!; };
    }
    throw new Error('token');
  };
  try {
    const node = expression(0);
    if (at !== tokens.length) return;
    return values => node(values);
  } catch { return; }
}
