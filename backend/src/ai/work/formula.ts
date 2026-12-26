/**
 * Calculated fields that people write themselves, as in a spreadsheet, and never run as code: only the functions below
 * exist. Also texts with fields filled in, and columns of a file matched to fields. Studied in Batch 7 (Twenty, EspoCRM,
 * ERPNext, Chatwoot); the code is Xroga's own.
 */
import { addDays, addMonths, dayNumber, daysBetween, weekday } from './dates.js';

export type Value = number | string | boolean | null | readonly Value[];
type Node = { value: Value } | { field: string } | { call: string; of: Node[] } | { list: Node[] };
export class FormulaProblem extends Error { constructor(message: string, readonly at = 0) { super(message); this.name = 'FormulaProblem'; } }
const clean = (value: number): number => { if (!Number.isFinite(value)) throw new FormulaProblem('The result is not a number: something is divided by nothing.'); return Number(value.toPrecision(15)) || 0; };
const num = (value: Value): number => { if (value === null || value === '') return 0; if (typeof value === 'boolean') return value ? 1 : 0; const read = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(/[\s,](?=\d{3}(?:\D|$))/g, '')) : NaN; if (!Number.isFinite(read)) throw new FormulaProblem(`“${String(value)}” is not a number.`); return read; };
const str = (value: Value): string => (value === null ? '' : Array.isArray(value) ? value.map((one) => str(one as Value)).join(', ') : String(value));
const truth = (value: Value): boolean => (Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? value !== '' && value.toLowerCase() !== 'false' : Boolean(value));
const day = (value: Value): string => { const text = str(value).slice(0, 10); dayNumber(text); return text; };
const flat = (values: readonly Value[]): Value[] => values.flatMap((one) => (Array.isArray(one) ? flat(one as readonly Value[]) : [one])), numbers = (values: readonly Value[]) => flat(values).filter((one) => one !== null && one !== '' && typeof one !== 'boolean').map(num);
const same = (a: Value, b: Value): boolean => { if ((a === null || a === '') && (b === null || b === '')) return true; if (a === null || b === null) return false; if (typeof a === 'number' || typeof b === 'number') { try { return Math.abs(num(a) - num(b)) < 1e-9; } catch { return false; } } return str(a).toLowerCase() === str(b).toLowerCase(); };
const order = (a: Value, b: Value): number => { if (typeof a === 'number' || typeof b === 'number') return num(a) - num(b); const x = str(a), y = str(b); return x < y ? -1 : x > y ? 1 : 0; };
const places = (value: Value | undefined) => Math.max(-10, Math.min(10, Math.trunc(value === undefined ? 0 : num(value))));
const roundAt = (value: number, count: number, how: (value: number) => number) => { const power = 10 ** count; return clean(how(Number((Math.abs(value) * power).toPrecision(14))) / power * Math.sign(value)); };
type Fn = readonly [least: number, most: number, run: (values: Value[], today: string) => Value];
const FUNCTIONS: Readonly<Record<string, Fn>> = {
  sum: [1, 99, (v) => clean(numbers(v).reduce((a, b) => a + b, 0))], average: [1, 99, (v) => { const all = numbers(v); return all.length ? clean(all.reduce((a, b) => a + b, 0) / all.length) : null; }],
  min: [1, 99, (v) => { const all = numbers(v); return all.length ? Math.min(...all) : null; }], max: [1, 99, (v) => { const all = numbers(v); return all.length ? Math.max(...all) : null; }], count: [1, 99, (v) => flat(v).filter((one) => one !== null && one !== '').length],
  round: [1, 2, ([a, b]) => roundAt(num(a!), places(b), Math.round)], roundup: [1, 2, ([a, b]) => roundAt(num(a!), places(b), Math.ceil)], rounddown: [1, 2, ([a, b]) => roundAt(num(a!), places(b), Math.floor)],
  floor: [1, 1, ([a]) => Math.floor(num(a!))], ceil: [1, 1, ([a]) => Math.ceil(num(a!))], abs: [1, 1, ([a]) => Math.abs(num(a!))], mod: [2, 2, ([a, b]) => { const by = num(b!); return clean(num(a!) - by * Math.floor(num(a!) / by)); }], power: [2, 2, ([a, b]) => clean(num(a!) ** num(b!))], sqrt: [1, 1, ([a]) => clean(Math.sqrt(num(a!)))],
  len: [1, 1, ([a]) => [...str(a!)].length], upper: [1, 1, ([a]) => str(a!).toUpperCase()], lower: [1, 1, ([a]) => str(a!).toLowerCase()], trim: [1, 1, ([a]) => str(a!).trim().replace(/\s+/g, ' ')], concat: [1, 99, (v) => flat(v).map(str).join('')], join: [2, 99, ([by, ...v]) => flat(v).map(str).filter(Boolean).join(str(by!))],
  left: [2, 2, ([a, b]) => [...str(a!)].slice(0, Math.max(num(b!), 0)).join('')], right: [2, 2, ([a, b]) => { const count = Math.max(num(b!), 0); return count ? [...str(a!)].slice(-count).join('') : ''; }], mid: [3, 3, ([a, b, c]) => [...str(a!)].slice(Math.max(num(b!) - 1, 0), Math.max(num(b!) - 1, 0) + Math.max(num(c!), 0)).join('')],
  contains: [2, 2, ([a, b]) => (Array.isArray(a) ? a.some((one) => same(one as Value, b!)) : str(a!).toLowerCase().includes(str(b!).toLowerCase()))], starts: [2, 2, ([a, b]) => str(a!).toLowerCase().startsWith(str(b!).toLowerCase())], ends: [2, 2, ([a, b]) => str(a!).toLowerCase().endsWith(str(b!).toLowerCase())], replace: [3, 3, ([a, b, c]) => (str(b!) ? str(a!).split(str(b!)).join(str(c!)) : str(a!))],
  not: [1, 1, ([a]) => !truth(a!)], isblank: [1, 1, ([a]) => a === null || a === '' || (Array.isArray(a) && !a.length)], number: [1, 1, ([a]) => num(a!)], text: [1, 2, ([a, b]) => (b === undefined ? str(a!) : num(a!).toFixed(Math.max(places(b), 0)))],
  today: [0, 0, (_, now) => now], year: [1, 1, ([a]) => Number(day(a!).slice(0, 4))], month: [1, 1, ([a]) => Number(day(a!).slice(5, 7))], day: [1, 1, ([a]) => Number(day(a!).slice(8, 10))], weekday: [1, 1, ([a]) => weekday(day(a!)) || 7], date: [3, 3, ([a, b, c]) => day(`${String(num(a!)).padStart(4, '0')}-${String(num(b!)).padStart(2, '0')}-${String(num(c!)).padStart(2, '0')}`)],
  days: [2, 2, ([a, b]) => daysBetween(day(a!), day(b!))], months: [2, 2, ([a, b]) => { const from = day(a!), to = day(b!), sign = dayNumber(to) < dayNumber(from) ? -1 : 1, [x, y] = sign < 0 ? [to, from] : [from, to]; let count = (Number(y.slice(0, 4)) - Number(x.slice(0, 4))) * 12 + Number(y.slice(5, 7)) - Number(x.slice(5, 7)); if (dayNumber(addMonths(x, count)) > dayNumber(y)) count -= 1; return count * sign || 0; }], adddays: [2, 2, ([a, b]) => addDays(day(a!), Math.trunc(num(b!)))], addmonths: [2, 2, ([a, b]) => addMonths(day(a!), Math.trunc(num(b!)))],
};
/** These decide for themselves which of their parts are worked out. */
const LAZY = new Set(['if', 'ifs', 'and', 'or', 'switch', 'iferror', 'first']);
export const formulaFunctions = [...Object.keys(FUNCTIONS), ...LAZY].map((name) => name.toUpperCase()).sort();

function parse(source: string): Node {
  if (source.length > 4_000) throw new FormulaProblem('The formula is too long.');
  const tokens: Array<{ kind: 'number' | 'text' | 'name' | 'field' | 'sign'; value: string; at: number }> = [], pattern = /\s+|(\d+(?:\.\d+)?|\.\d+)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\{([^{}]+)\}|\[([^\][]+)\]|([\p{L}_][\p{L}\p{M}\p{N}_.]*)|(<=|>=|<>|!=|==|&&|\|\||[-+*/%^&=<>(),;!])/uy;
  for (let at = source.startsWith('=') ? 1 : 0; at < source.length; at = pattern.lastIndex) {
    pattern.lastIndex = at; const hit = pattern.exec(source);
    if (!hit) throw new FormulaProblem(`“${source.slice(at, at + 8)}” cannot be read.`, at);
    if (hit[1]) tokens.push({ kind: 'number', value: hit[1], at }); else if (hit[2] !== undefined || hit[3] !== undefined) tokens.push({ kind: 'text', value: (hit[2] ?? hit[3])!.replace(/\\(.)/g, '$1'), at }); else if (hit[4] || hit[5]) tokens.push({ kind: 'field', value: (hit[4] ?? hit[5])!.trim(), at }); else if (hit[6]) tokens.push({ kind: 'name', value: hit[6], at }); else if (hit[7]) tokens.push({ kind: 'sign', value: hit[7], at });
  }
  let at = 0, deep = 0;
  const is = (...signs: string[]) => tokens[at]?.kind === 'sign' && signs.includes(tokens[at]!.value), wrong = (what: string) => new FormulaProblem(tokens[at] ? `${what} is expected before “${tokens[at]!.value}”.` : `${what} is missing at the end.`, tokens[at]?.at ?? source.length), expect = (sign: string) => { if (!is(sign)) throw wrong(`“${sign}”`); at += 1; };
  const LEVELS: ReadonlyArray<Readonly<Record<string, string>>> = [{ '||': 'or' }, { '&&': 'and' }, { '=': '=', '==': '=', '<>': '<>', '!=': '<>', '<': '<', '>': '>', '<=': '<=', '>=': '>=' }, { '&': 'concat' }, { '+': '+', '-': '-' }, { '*': '*', '/': '/', '%': 'mod' }];
  const level = (rank: number): Node => { if (rank >= LEVELS.length) return unary(); let left = level(rank + 1); while (tokens[at]?.kind === 'sign' && LEVELS[rank]![tokens[at]!.value]) { const call = LEVELS[rank]![tokens[at]!.value]!; at += 1; left = { call, of: [left, level(rank + 1)] }; } return left; };
  const unary = (): Node => { if (is('-', '+', '!')) { const sign = tokens[at]!.value; at += 1; const of = unary(); return sign === '-' ? { call: '*', of: [{ value: -1 }, of] } : sign === '!' ? { call: 'not', of: [of] } : of; } const base = one(); if (is('^')) { at += 1; return { call: 'power', of: [base, unary()] }; } return base; };
  const one = (): Node => {
    if ((deep += 1) > 200) throw new FormulaProblem('The formula has too many parts inside each other.');
    try {
      const token = tokens[at];
      if (!token) throw wrong('A value');
      if (is('(')) { at += 1; const inside = level(0); expect(')'); return inside; }
      if (token.kind === 'sign') throw wrong('A value');
      at += 1;
      if (token.kind === 'number') return { value: Number(token.value) };
      if (token.kind === 'text') return { value: token.value };
      if (token.kind === 'field') return { field: token.value };
      if (!is('(')) { const word = token.value.toLowerCase(); return word === 'true' || word === 'false' ? { value: word === 'true' } : word === 'blank' || word === 'null' ? { value: null } : { field: token.value }; }
      at += 1; const of: Node[] = [], name = token.value.toLowerCase();
      if (!is(')')) do { of.push(level(0)); } while (is(',', ';') && (at += 1));
      expect(')');
      const known = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
      if (!known && !LAZY.has(name)) throw new FormulaProblem(`There is no function “${token.value}”.`, token.at);
      const least = known ? known[0] : name === 'if' ? 2 : name === 'iferror' ? 2 : name === 'switch' ? 3 : 1, most = known ? known[1] : name === 'if' ? 3 : name === 'iferror' ? 2 : 99;
      if (of.length < least || of.length > most) throw new FormulaProblem(`${token.value.toUpperCase()} takes ${least === most ? least : `${least} to ${most}`} values, not ${of.length}.`, token.at);
      return { call: name, of };
    } finally { deep -= 1; }
  };
  const tree = level(0);
  if (at < tokens.length) throw wrong('An operator');
  return tree;
}
/** The fields a formula reads. */
export function formulaFields(source: string): string[] { const out = new Set<string>(), see = (node: Node): void => { if ('field' in node) out.add(node.field); if ('call' in node) node.of.forEach(see); if ('list' in node) node.list.forEach(see); }; see(parse(source)); return [...out]; }
/** Works out one formula. `read` gives the value of a field, or undefined when there is no such field. */
export function calculate(source: string, read: Readonly<Record<string, unknown>> | ((name: string) => unknown), today = new Date().toISOString().slice(0, 10)): Value {
  const field = (name: string): Value => { const found = typeof read === 'function' ? read(name) : Object.hasOwn(read, name) ? read[name] : (() => { const key = Object.keys(read).find((one) => one.toLowerCase() === name.toLowerCase()); return key === undefined ? undefined : read[key]; })(); if (found === undefined) throw new FormulaProblem(`There is no field “${name}”.`); return found instanceof Date ? found.toISOString() : typeof found === 'object' && found !== null && !Array.isArray(found) ? JSON.stringify(found) : found as Value; };
  let steps = 0;
  const run = (node: Node): Value => {
    if ((steps += 1) > 20_000) throw new FormulaProblem('The formula takes too long.');
    if ('value' in node) return node.value; if ('field' in node) return field(node.field); if ('list' in node) return node.list.map(run);
    const { call, of } = node;
    switch (call) {
      case 'if': return truth(run(of[0]!)) ? run(of[1]!) : of[2] ? run(of[2]) : null;
      case 'ifs': for (let at = 0; at + 1 < of.length; at += 2) if (truth(run(of[at]!))) return run(of[at + 1]!); return of.length % 2 ? run(of.at(-1)!) : null;
      case 'switch': { const value = run(of[0]!); for (let at = 1; at + 1 < of.length; at += 2) if (same(value, run(of[at]!))) return run(of[at + 1]!); return of.length % 2 ? null : run(of.at(-1)!); }
      case 'and': return of.every((one) => truth(run(one))); case 'or': return of.some((one) => truth(run(one)));
      case 'iferror': try { return run(of[0]!); } catch { return run(of[1]!); }
      case 'first': for (const one of of) { const value = run(one); if (value !== null && value !== '') return value; } return null;
    }
    const values = of.map(run), [a, b] = values as [Value, Value];
    switch (call) {
      // A day plus a number is a day, as in a spreadsheet.
      case '+': { const date = (value: Value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value); return date(a) ? addDays(a as string, num(b)) : date(b) ? addDays(b as string, num(a)) : clean(num(a) + num(b)); }
      case '-': { const date = (value: Value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value); return date(a) ? (date(b) ? daysBetween(day(b), day(a)) : addDays(day(a), -num(b))) : clean(num(a) - num(b)); }
      case '*': return clean(num(a) * num(b)); case '/': return clean(num(a) / num(b));
      case '=': return same(a, b); case '<>': return !same(a, b); case '<': return order(a, b) < 0; case '>': return order(a, b) > 0; case '<=': return order(a, b) <= 0; case '>=': return order(a, b) >= 0;
    }
    return FUNCTIONS[call]![2](values, today);
  };
  return run(parse(source));
}
/** Adds calculated fields to records. A formula may use another one; a circle is named, and one wrong record does not stop the rest. */
export function calculateFields<T extends Readonly<Record<string, unknown>>>(records: readonly T[], formulas: Readonly<Record<string, string>>, today?: string) {
  const names = Object.keys(formulas), needs = new Map(names.map((name) => [name, formulaFields(formulas[name]!).map((one) => names.find((other) => other.toLowerCase() === one.toLowerCase())).filter((one): one is string => Boolean(one))])), line: string[] = [], path: string[] = [];
  const visit = (name: string) => { if (line.includes(name)) return; if (path.includes(name)) throw new FormulaProblem(`These formulas need each other: ${[...path.slice(path.indexOf(name)), name].join(' → ')}.`); path.push(name); needs.get(name)!.forEach(visit); path.pop(); line.push(name); };
  names.forEach(visit);
  const problems: Array<{ row: number; field: string; why: string }> = [];
  const out = records.map((record, row) => { const next: Record<string, unknown> = { ...record }; for (const name of names) next[name] = null; for (const name of line) try { next[name] = calculate(formulas[name]!, next, today); } catch (error) { if (!(error instanceof Error)) throw error; next[name] = null; if (problems.length < 100) problems.push({ row: row + 1, field: name, why: error.message }); } return next as T & Record<string, Value>; });
  return { records: out, problems };
}

/** Fills {{first name}} and {{price|0}} in a letter or message. What is after | is used when a field is empty; an empty field without it is reported. For a page, pass `html` and values are made safe. */
export function fillText(text: string, record: Readonly<Record<string, unknown>>, options: { html?: boolean } = {}): { text: string; missing: string[] } {
  const missing = new Set<string>(), safe = (value: string) => (options.html ? value.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`) : value);
  const find = (name: string): unknown => name.split('.').reduce<unknown>((at, key) => (at && typeof at === 'object' ? (Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : Object.entries(at).find(([one]) => one.toLowerCase().replace(/[\s_-]/g, '') === key.toLowerCase().replace(/[\s_-]/g, ''))?.[1]) : undefined), record);
  return { text: text.replace(/\{\{\s*([^{}|]+?)\s*(?:\|([^{}]*))?\}\}/g, (_, name: string, other?: string) => { const value = Object.hasOwn(record, name) ? record[name] : find(name); if (value !== undefined && value !== null && value !== '') return safe(String(value)); if (other === undefined) missing.add(name); return safe(other?.trim() ?? ''); }), missing: [...missing] };
}

const SAME: ReadonlyArray<readonly string[]> = [['email', 'mail', 'emailaddress', 'correo', 'courriel', 'البريد', 'ईमेल', 'ایمیل'], ['phone', 'telephone', 'mobile', 'tel', 'phonenumber', 'cell', 'whatsapp', 'telefono', 'téléphone', 'telefon', 'هاتف', 'फोन', 'فون'], ['name', 'fullname', 'customer', 'contact', 'client', 'nombre', 'nom', 'الاسم', 'नाम', 'نام'], ['firstname', 'givenname', 'first'], ['lastname', 'surname', 'familyname', 'last'], ['company', 'organisation', 'organization', 'business', 'account', 'empresa', 'société', 'firma', 'شركة', 'कंपनी'], ['amount', 'total', 'sum', 'value', 'price', 'importe', 'montant', 'betrag', 'المبلغ', 'राशि', 'رقم'], ['date', 'day', 'createdat', 'fecha', 'datum', 'التاريخ', 'तारीख', 'تاریخ'], ['quantity', 'qty', 'units', 'count', 'cantidad', 'menge', 'الكمية', 'मात्रा'], ['address', 'street', 'direccion', 'adresse', 'العنوان', 'पता', 'پتہ'], ['city', 'town', 'ciudad', 'ville', 'stadt', 'المدينة', 'शहर', 'شہر'], ['country', 'pais', 'pays', 'land', 'الدولة', 'देश', 'ملک'], ['sku', 'code', 'itemcode', 'productcode', 'barcode', 'ref'], ['note', 'notes', 'comment', 'description', 'remarks']];
/** Matches the columns of a file to the fields of an app, by name and by what is in them. Uncertain ones are marked, and nothing is used twice. */
export function matchColumns(columns: readonly string[], fields: ReadonlyArray<{ id: string; label?: string; type?: 'text' | 'number' | 'date' | 'email' | 'phone' | 'choice'; choices?: readonly string[]; must?: boolean }>, rows: ReadonlyArray<Readonly<Record<string, unknown>>> = []) {
  const flatName = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{Mn}/gu, '').replace(/[^\p{L}\p{N}]/gu, ''), group = (name: string) => SAME.findIndex((list) => list.some((one) => flatName(one) === name));
  const looks = (column: string, field: (typeof fields)[number]): number => { const all = rows.slice(0, 200).map((row) => String(row[column] ?? '').trim()).filter(Boolean); if (!all.length || !field.type || field.type === 'text') return 0; const test: Record<string, (value: string) => boolean> = { number: (v) => /^[^\d-]{0,3}-?[\d.,\s]+[^\d]{0,3}$/.test(v), date: (v) => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(v), email: (v) => /^[^\s@]+@[^\s@]+\.\w+$/.test(v), phone: (v) => /^[+()\d\s.-]{7,20}$/.test(v), choice: (v) => (field.choices ?? []).some((one) => flatName(one) === flatName(v)) }, share = all.filter(test[field.type]!).length / all.length; return share > 0.8 ? 0.35 : share < 0.3 ? -0.6 : 0; };
  const pairs = columns.flatMap((column) => fields.map((field) => { const a = flatName(column), names = [flatName(field.id), flatName(field.label ?? field.id)], words = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u).filter(Boolean)), shared = [...words(column)].filter((word) => words(field.label ?? field.id).has(word)).length; const byName = names.includes(a) ? 1 : group(a) >= 0 && names.some((name) => group(name) === group(a)) ? 0.8 : shared ? 0.5 : a.length > 3 && names.some((name) => name.length > 3 && (name.includes(a) || a.includes(name))) ? 0.45 : 0; const seen = looks(column, field); return { column, field: field.id, points: byName ? byName + seen : seen > 0 && field.type !== 'number' && field.type !== 'date' ? 0.3 : 0 }; })).filter((one) => one.points >= 0.3).sort((a, b) => b.points - a.points);
  const map: Record<string, string> = {}, unsure: string[] = [], used = new Set<string>();
  for (const one of pairs) if (!map[one.column] && !used.has(one.field)) { map[one.column] = one.field; used.add(one.field); if (one.points < 0.75) unsure.push(one.column); }
  return { map, unsure, notUsed: columns.filter((one) => !map[one]), missing: fields.filter((field) => field.must && !used.has(field.id)).map((field) => field.id) };
}
