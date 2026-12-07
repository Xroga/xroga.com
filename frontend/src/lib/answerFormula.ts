/**
 * A small, closed formula language for calculators written in an answer: arithmetic, scientific and statistical
 * functions, comparisons and conditions. It is parsed and evaluated here, never passed to eval or Function.
 */
type Token = { kind: 'num'; value: number } | { kind: 'name'; value: string } | { kind: 'op'; value: string };

const whole = (x: number) => { if (!Number.isInteger(x) || x < 0) throw new Error('whole number'); return x; };
const fact = (x: number) => { let out = 1; for (let i = 2; i <= whole(x) && Number.isFinite(out); i++) out *= i; return out; };
const ncr = (n: number, r: number) => { if (whole(r) > whole(n)) return 0; let out = 1; for (let i = 1; i <= Math.min(r, n - r) && Number.isFinite(out); i++) out = out * (n - i + 1) / i; return Math.round(out); };
const gcd = (a: number, b: number): number => { let x = Math.abs(Math.round(a)), y = Math.abs(Math.round(b)); while (y) [x, y] = [y, x % y]; return x; };
const sum = (...x: number[]) => x.reduce((a, b) => a + b, 0);
const mean = (...x: number[]) => sum(...x) / x.length;
const median = (...x: number[]) => { const s = [...x].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const variance = (...x: number[]) => { const m = mean(...x); return sum(...x.map(v => (v - m) ** 2)) / (x.length - 1); };

/** Dates are whole days since 1970. */
const asDate = (n: number) => new Date(Math.round(n) * 86_400_000);
const date = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000;
const year = (n: number) => asDate(n).getUTCFullYear(), month = (n: number) => asDate(n).getUTCMonth() + 1, day = (n: number) => asDate(n).getUTCDate();
/** The first day on or after `from` with the same month and day as `n`. */
const anniversary = (n: number, from: number) => { const same = date(year(from), month(n), day(n)); return same >= from ? same : date(year(from) + 1, month(n), day(n)); };
/** Completed years from one date to a later one. */
const years = (a: number, b: number) => year(b) - year(a) - (date(year(b), month(a), day(a)) > b ? 1 : 0);

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  min: Math.min, max: Math.max, abs: Math.abs, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, sign: Math.sign, sqrt: Math.sqrt, cbrt: Math.cbrt, root: (x, n) => x ** (1 / n),
  ln: Math.log, log: (x, base = 10) => Math.log(x) / Math.log(base), log10: Math.log10, log2: Math.log2, exp: Math.exp, pow: Math.pow,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, rad: x => x * Math.PI / 180, deg: x => x * 180 / Math.PI, hypot: Math.hypot,
  fact, factorial: fact, ncr, npr: (n, r) => ncr(n, r) * fact(r), gcd, lcm: (a, b) => Math.abs(a * b) / (gcd(a, b) || 1), mod: (a, b) => a % b,
  sum, avg: mean, mean, average: mean, median, variance, stdev: (...x) => Math.sqrt(variance(...x)),
  date, year, month, day, anniversary, years,
  clamp: (x, low, high) => Math.min(Math.max(x, low), high),
};
/** Used only when no input or result carries the same name. */
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };
/** 0.1 + 0.2 - 0.3 is not exactly zero in a computer; what is left only from rounding is zero. */
function added(a: number, b: number): number {
  const sum = a + b;
  return Math.abs(sum) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-14 ? 0 : sum;
}

const SYMBOLS = ['<=', '>=', '==', '!=', '&&', '+', '-', '*', '/', '^', '%', '(', ')', ',', '!', '?', ':', '<', '>'];

function tokenize(source: string): Token[] | undefined {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    if (/^\s/.test(rest)) { i++; continue; }
    const number = /^(?:0x[0-9a-f]+|0b[01]+|0o[0-7]+|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)/i.exec(rest);
    if (number) { tokens.push({ kind: 'num', value: Number(number[0]) }); i += number[0].length; continue; }
    const name = /^[a-z_][a-z0-9_]*/i.exec(rest);
    if (name) { tokens.push({ kind: 'name', value: name[0].toLowerCase() }); i += name[0].length; continue; }
    const symbol = SYMBOLS.find(s => rest.startsWith(s));
    if (!symbol) return undefined;
    tokens.push({ kind: 'op', value: symbol }); i += symbol.length;
  }
  return tokens.length <= 400 ? tokens : undefined;
}

/** Parses once; the returned function evaluates with the current values. Undefined when the formula is not valid. */
export function compileFormula(source: string): ((values: Record<string, number>) => number) | undefined {
  const tokens = tokenize(source);
  if (!tokens?.length) return;
  let at = 0;
  type Node = (values: Record<string, number>) => number;
  const take = (value: string) => { const token = tokens[at]; if (token?.kind === 'op' && token.value === value) { at++; return true; } return false; };
  const word = (value: string) => { const token = tokens[at]; if (token?.kind === 'name' && token.value === value) { at++; return true; } return false; };
  const need = (value: string) => { if (!take(value)) throw new Error(value); };
  const expression = (depth: number): Node => {
    if (depth > 60) throw new Error('too deep');
    const test = either(depth);
    if (!take('?')) return test;
    const yes = expression(depth + 1); need(':'); const no = expression(depth + 1);
    return v => test(v) ? yes(v) : no(v);
  };
  const either = (depth: number): Node => {
    let left = both(depth);
    while (word('or')) { const l = left, r = both(depth); left = v => Number(Boolean(l(v)) || Boolean(r(v))); }
    return left;
  };
  const both = (depth: number): Node => {
    let left = compare(depth);
    while (word('and') || take('&&')) { const l = left, r = compare(depth); left = v => Number(Boolean(l(v)) && Boolean(r(v))); }
    return left;
  };
  const compare = (depth: number): Node => {
    const l = additive(depth);
    if (take('<=')) { const r = additive(depth); return v => Number(l(v) <= r(v)); }
    if (take('>=')) { const r = additive(depth); return v => Number(l(v) >= r(v)); }
    if (take('==')) { const r = additive(depth); return v => Number(l(v) === r(v)); }
    if (take('!=')) { const r = additive(depth); return v => Number(l(v) !== r(v)); }
    if (take('<')) { const r = additive(depth); return v => Number(l(v) < r(v)); }
    if (take('>')) { const r = additive(depth); return v => Number(l(v) > r(v)); }
    return l;
  };
  const additive = (depth: number): Node => {
    let left = term(depth);
    for (;;) {
      if (take('+')) { const l = left, r = term(depth); left = v => added(l(v), r(v)); }
      else if (take('-')) { const l = left, r = term(depth); left = v => added(l(v), -r(v)); }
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
    let base = primary(depth);
    while (take('!')) { const inner = base; base = v => fact(inner(v)); }
    if (take('^')) { const b = base, exponent = unary(depth + 1); return v => b(v) ** exponent(v); }
    return base;
  };
  const primary = (depth: number): Node => {
    const token = tokens[at++];
    if (!token) throw new Error('end');
    if (token.kind === 'num') { const value = token.value; return () => value; }
    if (token.kind === 'op' && token.value === '(') { const inner = expression(depth + 1); need(')'); return inner; }
    if (token.kind === 'name') {
      const name = token.value;
      if (take('(')) {
        const args: Node[] = [];
        if (!take(')')) { do args.push(expression(depth + 1)); while (take(',')); need(')'); }
        // Only the chosen side is worked out, so a guard such as if(x == 0, 0, 1/x) holds.
        if (name === 'if' && args.length === 3) return v => args[0]!(v) ? args[1]!(v) : args[2]!(v);
        const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name]! : undefined;
        if (!fn) throw new Error('function');
        return v => fn(...args.map(arg => arg(v)));
      }
      return v => {
        if (Object.hasOwn(v, name)) return v[name]!;
        if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name]!;
        throw new Error('unknown ' + name);
      };
    }
    throw new Error('token');
  };
  try {
    const node = expression(0);
    if (at !== tokens.length) return;
    return values => node(values);
  } catch { return; }
}
