/**
 * Checks on a table: what must be true of its columns and rows, how many break it and which ones. A check that cannot be
 * done is reported as not done and never as passed. Studied in Batch 7 (Great Expectations); the code is Xroga's own.
 */
import { checkKind, kindNames } from './kinds.js';
export type TableRow = Readonly<Record<string, unknown>>;
export interface Check {
  /** filled, unique, type, between, one of, not one of, matches, not matches, length, growing, falling, equal, above, same, sum, together unique, rows, columns, mean, median, middle, spread, total, distinct, in table, no outliers */
  is: string; column?: string; columns?: readonly string[]; value?: unknown; least?: number | string; most?: number | string; list?: readonly unknown[]; pattern?: string; type?: string; other?: string; where?: { column: string; is: unknown };
  /** The share of rows that must hold, 1 for all. */ share?: number; note?: string; strict?: boolean; within?: number; table?: string;
  /** For "schema": a JSON Schema every cell must fit. For "date format", `pattern` is a strftime format such as %d/%m/%Y. */
  schema?: unknown;
}
export interface CheckResult { check: string; ok: boolean | null; tested: number; wrong: number; share?: number; found?: unknown; examples: Array<{ row: number; value: unknown }>; why?: string }
const isEmpty = (value: unknown) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
const asNumber = (value: unknown): number => (typeof value === 'number' ? value : typeof value === 'string' && /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i.test(value) ? Number(value) : NaN);
/** Kinds that a column hardly fits by chance. */
const SURE = ['iban', 'gstin', 'isin', 'cnpj', 'issn', 'orcid', 'uuid', 'mac', 'ipv4', 'ethereum', 'doi'];
const DAY = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const isDay = (value: unknown) => typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(value.slice(0, 10))) && new Date(`${value.slice(0, 10)}T00:00:00Z`).toISOString().startsWith(value.slice(0, 10));
const TYPES: Record<string, (value: unknown) => boolean> = {
  number: (value) => Number.isFinite(asNumber(value)), whole: (value) => Number.isInteger(asNumber(value)), text: (value) => typeof value === 'string', date: isDay, 'yes or no': (value) => typeof value === 'boolean' || /^(?:true|false|yes|no|0|1)$/i.test(String(value)),
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value)), web: (value) => { try { return /^https?:$/.test(new URL(String(value)).protocol); } catch { return false; } }, json: (value) => { if (typeof value !== 'string') return typeof value === 'object'; try { JSON.parse(value); return true; } catch { return false; } },
};
/** Numbers by size, dates by time, other text by letters. Two different kinds cannot be compared. */
function compare(a: unknown, b: unknown): number {
  const x = asNumber(a), y = asNumber(b);
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x - y;
  if (isDay(a) && isDay(b)) return Date.parse(String(a)) - Date.parse(String(b));
  return Number.isNaN(x) && Number.isNaN(y) && typeof a === 'string' && typeof b === 'string' ? (a < b ? -1 : a > b ? 1 : 0) : NaN;
}
const key = (value: unknown) => { const number = asNumber(value); return Number.isNaN(number) ? `t${typeof value === 'object' ? JSON.stringify(value) : String(value)}` : `n${number}`; };
export function quantile(sorted: readonly number[], share: number): number { const place = (sorted.length - 1) * share, low = Math.floor(place); return sorted.length ? sorted[low]! + (sorted[Math.ceil(place)]! - sorted[low]!) * (place - low) : NaN; }
function pattern(source: string): RegExp {
  if (source.length > 300 || /\([^)]*[+*][^)]*\)\s*[+*{]/.test(source)) throw new Error('This pattern could take for ever. Write it without a repeat inside a repeat.');
  return new RegExp(source, 'u');
}
/** The first way a value breaks a JSON Schema, or '' when it fits. Words of a schema it does not know are refused, not skipped. */
const KNOWN = new Set(['$schema', '$id', 'title', 'description', 'default', 'examples', 'type', 'properties', 'required', 'items', 'enum', 'const', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'uniqueItems', 'additionalProperties', 'anyOf', 'allOf', 'oneOf', 'not']);
function misfit(value: unknown, schema: unknown, at = 'it', depth = 0): string {
  if (schema === true) return '';
  if (schema === false || depth > 30 || typeof schema !== 'object' || !schema) return `${at} is not allowed`;
  const s = schema as Record<string, any>, unknown = Object.keys(s).find((word) => !KNOWN.has(word));
  if (unknown) throw new Error(`This schema uses “${unknown}”, which is not checked here.`);
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value, inner = (part: unknown, of: unknown, name: string) => misfit(part, of, name, depth + 1);
  const types: string[] = s.type === undefined ? [] : [s.type].flat();
  if (types.length && !types.some((type) => (type === 'integer' ? Number.isInteger(value) : type === kind))) return `${at} is not ${types.join(' or ')}`;
  if (s.const !== undefined && JSON.stringify(value) !== JSON.stringify(s.const)) return `${at} is not ${JSON.stringify(s.const)}`;
  if (s.enum && !s.enum.some((one: unknown) => JSON.stringify(one) === JSON.stringify(value))) return `${at} is not one of the listed values`;
  if (typeof value === 'number' && ((s.minimum !== undefined && value < s.minimum) || (s.maximum !== undefined && value > s.maximum) || (typeof s.exclusiveMinimum === 'number' && value <= s.exclusiveMinimum) || (typeof s.exclusiveMaximum === 'number' && value >= s.exclusiveMaximum))) return `${at} is out of its limits`;
  if (typeof value === 'string' && (([...value].length < (s.minLength ?? 0)) || ([...value].length > (s.maxLength ?? Infinity)) || (s.pattern && !pattern(s.pattern).test(value.slice(0, 5000))))) return `${at} has the wrong length or form`;
  if (Array.isArray(value)) {
    if (value.length < (s.minItems ?? 0) || value.length > (s.maxItems ?? Infinity)) return `${at} has the wrong number of items`;
    if (s.uniqueItems && new Set(value.map((one) => JSON.stringify(one))).size < value.length) return `${at} repeats an item`;
    if (s.items !== undefined) for (let n = 0; n < value.length; n += 1) { const why = inner(value[n], s.items, `${at}[${n}]`); if (why) return why; }
  }
  if (kind === 'object') {
    const object = value as Record<string, unknown>, left = (s.required ?? []).find((name: string) => !(name in object));
    if (left) return `${at} has no ${left}`;
    for (const [name, part] of Object.entries(object)) {
      const own = s.properties && Object.prototype.hasOwnProperty.call(s.properties, name) ? s.properties[name] : s.additionalProperties;
      if (own !== undefined) { const why = inner(part, own, `${at}.${name}`); if (why) return why; }
    }
  }
  if (s.allOf) for (const one of s.allOf) { const why = inner(value, one, at); if (why) return why; }
  if (s.anyOf && !s.anyOf.some((one: unknown) => !inner(value, one, at))) return `${at} fits none of the choices`;
  if (s.oneOf && s.oneOf.filter((one: unknown) => !inner(value, one, at)).length !== 1) return `${at} does not fit exactly one choice`;
  if (s.not !== undefined && !inner(value, s.not, at)) return `${at} is what it must not be`;
  return '';
}
/** Whether a text is a real date and time written in a strftime format. */
function written(text: string, format: string): boolean {
  const parts: Record<string, [string, number?, number?]> = { Y: ['\\d{4}'], y: ['\\d{2}'], m: ['\\d{2}', 1, 12], d: ['\\d{2}', 1, 31], e: ['[ \\d]?\\d', 1, 31], H: ['\\d{2}', 0, 23], I: ['\\d{2}', 1, 12], M: ['\\d{2}', 0, 59], S: ['\\d{2}', 0, 60], f: ['\\d{1,9}'], j: ['\\d{3}', 1, 366], p: ['[AaPp][Mm]'], B: ['[A-Za-z]{3,9}'], b: ['[A-Za-z]{3}'], A: ['[A-Za-z]{6,9}'], a: ['[A-Za-z]{3}'], z: ['(?:Z|[+-]\\d{2}:?\\d{2})'], '%': ['%'] };
  const order: string[] = [];
  const source = format.replace(/%(.)|[.*+?^${}()|[\]\\]/g, (all, code: string | undefined) => {
    if (code === undefined) return `\\${all}`;
    const part = parts[code];
    if (!part) throw new Error(`The format letter %${code} is not known.`);
    if (code === '%') return '%';
    order.push(code);
    return `(${part[0]})`;
  });
  const found = new RegExp(`^${source}$`).exec(text);
  if (!found) return false;
  const read: Record<string, string> = {};
  for (let n = 0; n < order.length; n += 1) {
    const [, low, high] = parts[order[n]!]!, value = found[n + 1]!;
    if (low !== undefined && (Number(value) < low || Number(value) > high!)) return false;
    read[order[n]!] = value;
  }
  // 30 February is well written and is still no date.
  if (read.m && read.d) { const year = read.Y ? Number(read.Y) : 2000, date = new Date(Date.UTC(year, Number(read.m) - 1, Number(read.d))); date.setUTCFullYear(year); return date.getUTCMonth() === Number(read.m) - 1; }
  return true;
}
/** checkTable(rows, checks, { tables }): each check with how many rows were tested, how many broke it, and the first of them (row 1 is the first row of data). */
export function checkTable(rows: readonly TableRow[], checks: readonly Check[], options: { tables?: Readonly<Record<string, readonly TableRow[]>>; examples?: number } = {}): { ok: boolean; passed: number; failed: number; notDone: number; results: CheckResult[] } {
  const names = new Set(rows.flatMap((row, index) => (index < 1000 ? Object.keys(row) : []))), most = options.examples ?? 5;
  const results = checks.map((check): CheckResult => {
    const label = check.note ?? [check.column ?? check.columns?.join(' + '), check.is, check.type ?? check.pattern ?? check.list?.slice(0, 6).join(', ') ?? check.other ?? check.table, check.least !== undefined || check.most !== undefined ? `${check.least ?? '…'} to ${check.most ?? '…'}` : check.value].filter((part) => part !== undefined && part !== '').join(' ');
    const none = (why: string): CheckResult => ({ check: label, ok: null, tested: 0, wrong: 0, examples: [], why });
    const missing = [check.column, check.other, check.where?.column, ...(check.is === 'columns' ? [] : check.columns ?? [])].filter((name): name is string => name !== undefined && !names.has(name) && !(check.is === 'in table' && name === check.other));
    if (check.is === 'columns') { const wanted = check.columns ?? [], left = wanted.filter((name) => !names.has(name)), extra = check.strict ? [...names].filter((name) => !wanted.includes(name)) : []; return { check: label, ok: !left.length && !extra.length, tested: wanted.length, wrong: left.length + extra.length, examples: [], ...(left.length || extra.length ? { why: [left.length && `missing: ${left.join(', ')}`, extra.length && `not expected: ${extra.join(', ')}`].filter(Boolean).join('; ') } : {}) }; }
    if (check.is === 'rows') { const ok = (check.value === undefined || rows.length === Number(check.value)) && (check.least === undefined || rows.length >= Number(check.least)) && (check.most === undefined || rows.length <= Number(check.most)); return { check: label, ok, tested: rows.length, wrong: 0, found: rows.length, examples: [] }; }
    if (missing.length) return none(`there is no column “${missing[0]}”`);
    if (!rows.length) return none('the table has no rows');
    const inside = (value: unknown) => (check.least === undefined || (check.strict ? compare(value, check.least) > 0 : compare(value, check.least) >= 0)) && (check.most === undefined || (check.strict ? compare(value, check.most) < 0 : compare(value, check.most) <= 0));
    const picked = rows.map((row, index) => ({ row, index })).filter(({ row }) => !check.where || key(row[check.where.column]) === key(check.where.is));
    const column = check.column ?? check.columns?.[0];
    if (!column) return none('it names no column');
    const each = (test: (value: unknown, row: TableRow, index: number) => boolean, withEmpty = false, show?: (row: TableRow) => unknown): CheckResult => {
      const wrong: CheckResult['examples'] = [];
      let tested = 0, bad = 0;
      picked.forEach(({ row, index }, place) => { if (!withEmpty && (isEmpty(row[column]) || (check.other !== undefined && check.is !== 'in table' && isEmpty(row[check.other])))) return; tested += 1; if (!test(row[column], row, place)) { bad += 1; if (wrong.length < most) wrong.push({ row: index + 1, value: show ? show(row) : row[column] ?? null }); } });
      if (!tested) return none('every value is empty');
      const share = (tested - bad) / tested;
      return { check: label, ok: share >= (check.share ?? 1), tested, wrong: bad, share: Number(share.toFixed(4)), examples: wrong };
    };
    const figure = (work: (values: number[]) => number): CheckResult => {
      const all = picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value)), values = all.map(asNumber).filter(Number.isFinite);
      if (!values.length) return none('no value is a number');
      if (values.length < all.length) return { ...none(`${all.length - values.length} of ${all.length} values are not numbers`), ok: false, tested: all.length, wrong: all.length - values.length };
      const found = Number(work(values).toPrecision(12)), aim = check.value === undefined ? true : Math.abs(found - Number(check.value)) <= (check.within ?? 1e-9);
      return { check: label, ok: aim && inside(found), tested: values.length, wrong: 0, found, examples: [] };
    };
    try {
      switch (check.is) {
        case 'schema': return check.schema === undefined ? none('it has no schema') : each((value) => { let read = value; if (typeof value === 'string' && /^\s*[[{]/.test(value)) { try { read = JSON.parse(value); } catch { return false; } } return !misfit(read, check.schema); });
        case 'date format': return check.pattern ? each((value) => written(String(value), check.pattern!)) : none('it has no format');
        case 'filled': return each((value) => !isEmpty(value), true);
        case 'unique': case 'together unique': { const fields = check.columns?.length ? check.columns : [column], sign = (row: TableRow) => fields.map((name) => key(row[name])).join('\u0001'), count = new Map<string, number>(); for (const { row } of picked) if (!fields.some((name) => isEmpty(row[name]))) count.set(sign(row), (count.get(sign(row)) ?? 0) + 1); return each((_, row) => (count.get(sign(row)) ?? 1) === 1, false, fields.length > 1 ? (row) => fields.map((name) => row[name]) : undefined); }
        case 'type': { const test = TYPES[check.type ?? '']; return test ? each(test) : kindNames.includes(check.type ?? '') ? each((value) => checkKind(value, check.type!).ok) : none(`“${check.type}” is not a type; use ${[...Object.keys(TYPES), ...kindNames].join(', ')}`); }
        case 'between': return check.least === undefined && check.most === undefined ? none('it has no limit') : each(inside);
        case 'one of': case 'not one of': { if (!check.list?.length) return none('it has no list'); const list = new Set(check.list.map(key)); return each((value) => list.has(key(value)) === (check.is === 'one of')); }
        case 'matches': case 'not matches': { const test = pattern(check.pattern ?? ''); return each((value) => test.test(String(value).slice(0, 5000)) === (check.is === 'matches')); }
        case 'length': return each((value) => { const size = [...String(value)].length; return size >= Number(check.least ?? 0) && size <= Number(check.most ?? Infinity); });
        case 'growing': case 'falling': { let before: unknown; const turn = check.is === 'growing' ? 1 : -1; return each((value) => { const ok = before === undefined || (check.strict ? compare(value, before) * turn > 0 : compare(value, before) * turn >= 0); before = value; return ok; }); }
        case 'equal': return check.other === undefined ? each((value) => key(value) === key(check.value)) : each((value, row) => key(value) === key(row[check.other!]), true, (row) => [row[column], row[check.other!]]);
        case 'above': return check.other === undefined ? none('it needs another column to compare with') : each((value, row) => (check.strict === false ? compare(value, row[check.other!]) >= 0 : compare(value, row[check.other!]) > 0), false, (row) => [row[column], row[check.other!]]);
        case 'same': { const first = picked.find(({ row }) => !isEmpty(row[column]))?.row[column]; return each((value) => key(value) === key(first)); }
        case 'sum': { const parts = check.columns ?? []; if (parts.length < 2 && check.other === undefined) return none('it needs the columns to add'); return each((_, row) => Math.abs(parts.reduce((sum, name) => sum + (isEmpty(row[name]) ? 0 : asNumber(row[name])), 0) - (check.other !== undefined ? asNumber(row[check.other]) : Number(check.value))) <= (check.within ?? 0.005), false, (row) => [...parts, ...(check.other ? [check.other] : [])].map((name) => row[name])); }
        case 'in table': { const other = options.tables?.[check.table ?? '']; if (!other) return none(`there is no table “${check.table}”`); const field = check.other ?? column; if (!other.some((row) => field in row)) return none(`there is no column “${field}” in “${check.table}”`); const there = new Set(other.map((row) => key(row[field]))); return each((value) => there.has(key(value))); }
        case 'no outliers': { const values = picked.map(({ row }) => asNumber(row[column])).filter(Number.isFinite).sort((a, b) => a - b), low = quantile(values, 0.25), high = quantile(values, 0.75), room = (high - low) * Number(check.value ?? 3); if (values.length < 8) return none('there are too few numbers to tell'); return each((value) => { const number = asNumber(value); return !Number.isFinite(number) || (number >= low - room && number <= high + room); }); }
        case 'distinct': { const found = new Set(picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value)).map(key)).size; return { check: label, ok: (check.value === undefined || found === Number(check.value)) && inside(found), tested: picked.length, wrong: 0, found, examples: [] }; }
        case 'not future': { const now = String(check.value ?? new Date().toISOString().slice(0, 10)); return each((value) => isDay(value) && String(value).slice(0, now.length) <= now); }
        case 'decimals': return each((value) => { const text = String(value).trim(); return Number.isFinite(asNumber(value)) && !/e/i.test(text) && (/\.(\d+)$/.exec(text)?.[1]?.length ?? 0) <= Number(check.most ?? 2); });
        case 'no gaps': { const step = String(check.value ?? 'day'), at = (value: unknown) => { const day = String(value).slice(0, 10); return step === 'month' ? Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) : step === 'number' ? asNumber(value) : Date.parse(day) / (step === 'week' ? 604_800_000 : 86_400_000); }, all = picked.map(({ row }) => row[column]).filter((value) => !isEmpty(value)); if (!['day', 'week', 'month', 'number'].includes(step)) return none('value must be day, week, month or number'); if (!all.length || !all.every((value) => (step === 'number' ? Number.isInteger(asNumber(value)) : isDay(value)))) return none(step === 'number' ? 'not every value is a whole number' : 'not every value is a date'); const first = Math.min(...all.slice(0, 50_000).map(at)), places = [...new Set(all.map((value) => (step === 'week' ? Math.round(at(value) - first) : at(value))))].sort((a, b) => a - b), gaps: Array<{ row: number; value: unknown }> = []; let left = 0; places.forEach((place, index) => { const before = places[index - 1]; if (before !== undefined && place - before > 1) { left += place - before - 1; if (gaps.length < most) gaps.push({ row: picked.findIndex(({ row }) => !isEmpty(row[column]) && (step === 'week' ? Math.round(at(row[column]) - first) : at(row[column])) === place) + 1, value: `${place - before - 1} missing before this` }); } }); return { check: label, ok: !left, tested: places.length, wrong: left, examples: gaps }; }
        case 'first digits': { const digits = picked.map(({ row }) => Math.abs(asNumber(row[column]))).filter((value) => Number.isFinite(value) && value > 0).map((value) => Number(value.toExponential()[0])); if (digits.length < 300) return none('it needs at least 300 numbers'); const off = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => ({ digit, share: digits.filter((one) => one === digit).length / digits.length, usual: Math.log10(1 + 1 / digit) })), miss = off.reduce((sum, one) => sum + Math.abs(one.share - one.usual), 0) / 9; return { check: label, ok: miss <= Number(check.most ?? 0.015), tested: digits.length, wrong: 0, found: Number(miss.toFixed(4)), examples: [], why: `${off.filter((one) => Math.abs(one.share - one.usual) > 0.02).map((one) => `${one.digit} begins ${(one.share * 100).toFixed(1)} percent of them, usually ${(one.usual * 100).toFixed(1)}`).join('; ') || 'as usual'}. Only fits amounts that grew freely over several sizes; a difference is a reason to look and proves nothing` }; }
        case 'mean': return figure((values) => values.reduce((a, b) => a + b, 0) / values.length);
        case 'total': return figure((values) => values.reduce((a, b) => a + b, 0));
        case 'median': return figure((values) => quantile(values.sort((a, b) => a - b), 0.5));
        case 'middle': return figure((values) => quantile(values.sort((a, b) => a - b), Number(check.share ?? 0.5)));
        case 'spread': return figure((values) => { const mean = values.reduce((a, b) => a + b, 0) / values.length; return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(values.length - 1, 1)); });
        default: return none(`“${check.is}” is not a check`);
      }
    } catch (error) { return none(error instanceof Error ? error.message : String(error)); }
  });
  const count = (ok: boolean | null) => results.filter((result) => result.ok === ok).length;
  // A list with nothing in it, or with something left undone, proves nothing and is not a pass.
  return { ok: results.length > 0 && results.every((result) => result.ok === true), passed: count(true), failed: count(false), notDone: count(null), results };
}
/** Checks that a good table seems to keep already, to start from. Each is a guess from this data: a person decides which are rules. */
export function suggestChecks(rows: readonly TableRow[]): Check[] {
  if (rows.length < 5) return [];
  const out: Check[] = [{ is: 'columns', columns: [...new Set(rows.slice(0, 1000).flatMap((row) => Object.keys(row)))] }];
  for (const column of out[0]!.columns!) {
    const values = rows.map((row) => row[column]).filter((value) => !isEmpty(value)), full = values.length / rows.length;
    if (full >= 0.98) out.push({ is: 'filled', column, ...(full < 1 ? { share: 0.98 } : {}) });
    if (values.length < 5) continue;
    const distinct = new Set(values.map(key)), seen = values.slice(0, 200), known = (name: string) => seen.every((value) => typeof value === 'string' && checkKind(value, name).ok) && values.filter((value) => checkKind(value, name).ok).length / values.length >= 0.97, type = SURE.find(known) ?? ['whole', 'number', 'date', 'email', 'web'].find((name) => values.filter(TYPES[name]!).length / values.length >= 0.97);
    if (type) out.push({ is: 'type', column, type });
    if (distinct.size / values.length >= 0.99 && (/(?:^|[_\s])(?:id|no|number|code|email|sku|key)$/i.test(column) || /[a-z]Id$/.test(column) || type === 'email')) out.push({ is: 'unique', column });
    if (type === 'whole' || type === 'number') { const numbers = values.map(asNumber).filter(Number.isFinite); if (numbers.reduce((least, value) => Math.min(least, value), Infinity) >= 0) out.push({ is: 'between', column, least: 0 }); if (distinct.size > 8) out.push({ is: 'no outliers', column }); }
    else if (!type && distinct.size <= 12 && values.length / distinct.size >= 4) { const count = new Map<string, { value: unknown; times: number }>(); for (const value of values) { const held = count.get(key(value)) ?? { value, times: 0 }; held.times += 1; count.set(key(value), held); } out.push({ is: 'one of', column, list: [...count.values()].filter((one) => one.times > 1).map((one) => one.value) }); }
  }
  return out;
}

/** The chance that chi-square is at least this large by luck alone. */
function chiTail(value: number, freedom: number): number {
  if (value <= 0) return 1;
  const a = freedom / 2, x = value / 2, logGamma = (z: number): number => { const parts = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let sum = 1.000000000190015; parts.forEach((one, index) => { sum += one / (z + index + 1); }); return -(z + 5.5) + (z + 0.5) * Math.log(z + 5.5) + Math.log(2.5066282746310005 * sum / z); }, front = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) { let term = 1 / a, sum = term; for (let n = 1; n < 1_000 && term > sum * 1e-14; n += 1) { term *= x / (a + n); sum += term; } return Math.min(Math.max(1 - sum * front, 0), 1); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let n = 1; n < 1_000; n += 1) { const an = -n * (n - a); b += 2; d = 1 / (an * d + b || 1e-300); c = b + an / c || 1e-300; const step = d * c; h *= step; if (Math.abs(step - 1) < 1e-14) break; }
  return Math.min(Math.max(front * h, 0), 1);
}
/** Compares a new table with an older one, column by column: new or missing columns, more gaps, other kinds of values, and whether the values are spread differently. */
export function compareTables(before: readonly TableRow[], after: readonly TableRow[], columns?: readonly string[]) {
  const names = (rows: readonly TableRow[]) => [...new Set(rows.slice(0, 1_000).flatMap((row) => Object.keys(row)))], was = names(before), now = names(after), empty = (value: unknown) => value === null || value === undefined || value === '', round = (value: number) => Number(value.toPrecision(4));
  const both = (columns ?? was).filter((name) => was.includes(name) && now.includes(name)).map((column) => {
    const read = (rows: readonly TableRow[]) => rows.map((row) => row[column]).filter((value) => !empty(value)), a = read(before), b = read(after), gaps = (rows: readonly TableRow[], full: unknown[]) => (rows.length ? (rows.length - full.length) / rows.length * 100 : 0), base = { column, gapsBefore: round(gaps(before, a)), gapsNow: round(gaps(after, b)) }, isNumber = (value: unknown) => typeof value === 'number' || (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()));
    const more = base.gapsNow - base.gapsBefore > 5 ? [`more gaps: ${base.gapsBefore} to ${base.gapsNow} percent`] : [];
    if (a.length < 20 || b.length < 20) return { ...base, moved: more.length ? true : null, why: [...more, 'too few values to compare how they are spread'] };
    if (a.every(isNumber) && b.every(isNumber)) {
      const x = a.map(Number).sort((p, q) => p - q), y = b.map(Number).sort((p, q) => p - q); let i = 0, j = 0, gap = 0;
      while (i < x.length && j < y.length) { const at = Math.min(x[i]!, y[j]!); while (i < x.length && x[i] === at) i += 1; while (j < y.length && y[j] === at) j += 1; gap = Math.max(gap, Math.abs(i / x.length - j / y.length)); }
      const size = Math.sqrt(x.length * y.length / (x.length + y.length)), t = (size + 0.12 + 0.11 / size) * gap; let luck = 0; for (let k = 1; k <= 100; k += 1) luck += 2 * (-1) ** (k - 1) * Math.exp(-2 * k * k * t * t); luck = t < 0.2 ? 1 : Math.min(Math.max(luck, 0), 1);
      // With very many rows the smallest shift is “significant”, so it must also be large enough to matter.
      const moved = luck < 0.01 && gap >= 0.1;
      // KL divergence over ten equal parts of the old values.
      const edges = Array.from({ length: 9 }, (_, n) => quantile(x, (n + 1) / 10)), parts = (values: number[]) => { const out = new Array<number>(10).fill(0.5); for (const value of values) out[edges.filter((edge) => value > edge).length]! += 1; return out.map((one) => one / (values.length + 5)); }, p = parts(y), q = parts(x), kl = p.reduce((sum, one, n) => sum + one * Math.log(one / q[n]!), 0);
      return { ...base, test: 'Kolmogorov–Smirnov', klDivergence: round(kl), gap: round(gap), byLuck: round(luck), middleBefore: round(quantile(x, 0.5)), middleNow: round(quantile(y, 0.5)), moved: moved || more.length > 0, why: [...more, ...(moved ? ['the numbers are spread differently'] : [])] };
    }
    const count = (list: unknown[]) => { const out = new Map<string, number>(); for (const one of list) out.set(String(one), (out.get(String(one)) ?? 0) + 1); return out; }, x = count(a), y = count(b), kinds = new Set([...x.keys(), ...y.keys()]);
    if (kinds.size > Math.min(a.length, b.length) / 5 || kinds.size < 2) { const fresh = [...y.keys()].filter((one) => !x.has(one)); return { ...base, moved: more.length ? true : kinds.size < 2 ? false : null, why: [...more, ...(kinds.size < 2 ? [] : ['almost every value differs, so only gaps were compared'])], ...(kinds.size < 2 && fresh.length ? { newValues: fresh.slice(0, 5) } : {}) }; }
    // KL divergence of the new shares from the old, with half a row added to every value so an unseen one does not make it endless.
    let kl = 0;
    for (const kind of kinds) { const p = ((y.get(kind) ?? 0) + 0.5) / (b.length + kinds.size / 2), q = ((x.get(kind) ?? 0) + 0.5) / (a.length + kinds.size / 2); kl += p * Math.log(p / q); }
    let chi = 0, other: [number, number] = [0, 0], cells = 0; const total = a.length + b.length, add = (p: number, q: number) => { for (const [seen, size] of [[p, a.length], [q, b.length]] as const) { const expected = (p + q) * size / total; chi += (seen - expected) ** 2 / expected; } cells += 1; };
    // Values that are too rare for the test are counted together.
    for (const kind of kinds) { const p = x.get(kind) ?? 0, q = y.get(kind) ?? 0; if ((p + q) * Math.min(a.length, b.length) / total < 5) other = [other[0] + p, other[1] + q]; else add(p, q); }
    if (other[0] + other[1]) add(...other);
    const luck = cells > 1 ? chiTail(chi, cells - 1) : 1, strength = Math.sqrt(chi / total), fresh = [...y.keys()].filter((one) => !x.has(one)), moved = luck < 0.01 && strength >= 0.1;
    return { ...base, test: 'chi-square', cramersPhi: round(strength), klDivergence: round(kl), gap: round(strength), byLuck: round(luck), moved: moved || more.length > 0, why: [...more, ...(moved ? ['the values come in other shares'] : [])], ...(fresh.length ? { newValues: fresh.slice(0, 5) } : {}) };
  });
  return { rowsBefore: before.length, rowsNow: after.length, added: now.filter((name) => !was.includes(name)), removed: was.filter((name) => !now.includes(name)), columns: both, moved: both.filter((one) => one.moved).map((one) => one.column) };
}
