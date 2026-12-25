// `data_ops`: exact list work on rows the agent collected from pages (prospects, products, contacts, search results): remove duplicates, filter, sort, pick columns,
// fill a template per row, group and count. The model decides what to do; this does it without miscounting or silently dropping a row, and says what it dropped.
// Pure and deterministic; it never evaluates code.
import { parsePay } from './pay';
import { didYouMean } from './suggest';

export type Row = Record<string, string | number | boolean | null>;

export interface DataStep {
  op: 'dedupe' | 'filter' | 'sort' | 'pick' | 'template' | 'group' | 'limit' | 'validate' | 'csv' | 'pay' | 'reconcile' | 'join' | 'check' | 'profile' | 'derive' | 'window' | 'pivot' | 'append';
  /** dedupe / sort / group: the field or fields to look at. */
  /** reconcile / join: the other list. */
  with?: Row[];
  by?: string | string[];
  /** dedupe: also ignore case, punctuation, a leading www. or protocol, a trailing slash and +tags in an email. */
  loose?: boolean;
  /** dedupe / group: rows are one entity when ANY of the `by` fields match (compared loosely), directly or through another row. */
  any?: boolean;
  /** filter: the field, test and value. */
  field?: string;
  test?: 'eq' | 'ne' | 'contains' | 'notcontains' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'notempty' | 'matches' | 'in' | 'between';
  value?: string | number;
  /** sort */
  order?: 'asc' | 'desc';
  /** pick: the columns to keep, in this order. */
  fields?: string[];
  /** template: a new column named `as` made from `text` with {field} filled per row, e.g. "Hello {first},". */
  as?: string;
  text?: string;
  /** limit */
  n?: number;
  /** validate: what the field must look like, and whether the rows that fail are removed (default: only reported). */
  kind?: 'email' | 'url' | 'phone' | 'number' | 'notempty' | 'add' | 'subtract' | 'multiply' | 'divide' | 'percent' | 'running' | 'rank' | 'share' | 'change';
  drop?: boolean;
  /** check: the values a field may hold. */
  values?: Array<string | number>;
}

export const MAX_ROWS = 1_000_000;
const MAX_STEPS = 200;
const OPS = new Set(['dedupe', 'filter', 'sort', 'pick', 'template', 'group', 'limit', 'validate', 'csv', 'pay', 'reconcile', 'join', 'check', 'profile', 'derive', 'window', 'pivot', 'append']);

const SHAPES: Partial<Record<NonNullable<DataStep['kind']>, (v: string) => boolean>> = {
  email: v => /^[^\s@<>()]+@[^\s@<>()]+\.[A-Za-z]{2,}$/.test(v),
  url: v => {
    try {
      const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
      return /^https?:$/.test(u.protocol) && /\.[A-Za-z]{2,}$/.test(u.hostname);
    } catch {
      return false;
    }
  },
  phone: v => { const d = v.replace(/[^\d]/g, ''); return /^[+()\d][\d\s().+-]*$/.test(v) && d.length >= 7 && d.length <= 15; },
  number: v => v !== '' && Number.isFinite(Number(v.replace(/[,\s]/g, '').replace(/^[$£€]/, ''))),
  notempty: v => v !== '',
};

/** The rows as CSV text (RFC 4180 quoting). A cell that would open as a formula in a spreadsheet (= + - @ first) is prefixed with an apostrophe. Columns: `fields`, or every key in first-seen order. */
export function toCsv(rows: Row[], fields?: string[]): string {
  const cols = fields?.length ? fields : [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = (v: unknown) => {
    let t = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(t) && !/^[+-]?[\d.,]+$/.test(t)) t = `'${t}`;
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [cols.map(cell).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
}

const keysOf = (by: unknown): string[] => (Array.isArray(by) ? by : typeof by === 'string' ? [by] : []).map(String).filter(Boolean);
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** The comparison form of a value: trimmed, lower case, spaces collapsed; loose also drops protocol, www., punctuation, a trailing slash and an email's +tag. */
export function normalise(v: unknown, loose: boolean): string {
  let s = text(v).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!loose) return s;
  s = s.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '').replace(/\+[^@\s]*(?=@)/, '');
  return s.replace(/[^\p{L}\p{N}@. ]/gu, '').replace(/\s+/g, ' ').trim();
}

const num = (v: unknown): number => Number(text(v).replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[^\d.eE+-]/g, ''));

function passes(row: Row, s: DataStep): boolean {
  const have = row[s.field!];
  const a = text(have);
  const b = text(s.value);
  // Dates written year first compare as dates, everything else as numbers (NocoDB's filter operators: in, between, date comparisons).
  const many = Array.isArray(s.value) ? s.value.map(v => text(v)) : b.split(',');
  const dated = (v: string) => (/^\s*\d{4}-\d{2}-\d{2}/.test(v) ? Date.parse(v.trim()) : num(v));
  switch (s.test) {
    case 'in': return many.some(v => v.trim().toLowerCase() === a.trim().toLowerCase());
    case 'between': {
      if (many.length !== 2) throw new Error(`filter on "${s.field}": between needs value [low, high]`);
      return dated(a) >= dated(many[0]!) && dated(a) <= dated(many[1]!);
    }
    case 'eq': return a.trim().toLowerCase() === b.trim().toLowerCase();
    case 'ne': return a.trim().toLowerCase() !== b.trim().toLowerCase();
    case 'contains': return a.toLowerCase().includes(b.toLowerCase());
    case 'notcontains': return !a.toLowerCase().includes(b.toLowerCase());
    case 'gt': return dated(a) > dated(b);
    case 'gte': return dated(a) >= dated(b);
    case 'lt': return dated(a) < dated(b);
    case 'lte': return dated(a) <= dated(b);
    case 'empty': return a.trim() === '';
    case 'notempty': return a.trim() !== '';
    case 'matches': {
      try { return new RegExp(b, 'i').test(a); } catch { throw new Error(`filter on "${s.field}": "${b}" is not a valid pattern`); }
    }
    default: throw new Error(`filter needs test: one of eq, ne, contains, notcontains, gt, gte, lt, lte, empty, notempty, matches, in, between`);
  }
}

export interface DataResult { rows: Row[]; notes: string[]; groups?: Array<Record<string, string | number>>; csv?: string }

/**
 * For each row, the first row that is the same entity: rows are joined when any of the fields holds the same value, compared loosely, and a chain counts
 * (row 1 and row 3 are one when row 2 shares the website of one and the e-mail of the other). An empty field joins nothing.
 */
function entities(rows: Row[], by: string[]): number[] {
  const parent = rows.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const first = new Map<string, number>();
  rows.forEach((r, i) => {
    for (const f of by) {
      const v = normalise(r[f], true);
      if (!v) continue;
      const key = `${f}\u0001${v}`;
      const at = first.get(key);
      if (at === undefined) { first.set(key, i); continue; }
      const [a, b] = [root(at), root(i)];
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  return rows.map((_, i) => root(i));
}

export function runDataOps(input: Row[], steps: DataStep[]): DataResult {
  if (!Array.isArray(input) || !input.length) throw new Error('rows is a non-empty list of objects');
  if (input.length > MAX_ROWS) throw new Error(`rows holds at most ${MAX_ROWS} items; split the list`);
  if (!Array.isArray(steps) || !steps.length) throw new Error('steps is a non-empty list such as [{"op":"dedupe","by":"email"}]');
  if (steps.length > MAX_STEPS) throw new Error(`at most ${MAX_STEPS} steps`);
  let rows = input.map(r => ({ ...r }));
  let groups: DataResult['groups'];
  let csv: string | undefined;
  const notes: string[] = [`start: ${rows.length} rows`];
  for (const [i, s] of steps.entries()) {
    const at = `step ${i + 1} (${s?.op})`;
    if (!s || !OPS.has(s.op)) throw new Error(`${at}: op is one of ${[...OPS].join(', ')}`);
    const before = rows.length;
    // A misspelled column used to empty the list or sort nothing without a word: say so, with the nearest real name.
    if (['dedupe', 'filter', 'sort', 'pick', 'group', 'validate', 'pay', 'check', 'derive', 'window', 'pivot', 'limit'].includes(s.op) && rows.length) {
      const columns = new Set(rows.flatMap(r => Object.keys(r)));
      for (const f of [...keysOf(s.by), ...keysOf(s.fields), ...(s.field ? [s.field] : [])]) {
        if (!columns.has(f)) throw new Error(`${at}: the rows have no column "${f}".${didYouMean(f, columns) || ` Columns: ${[...columns].slice(0, 30).join(', ')}`}`);
      }
    }
    if (s.op === 'dedupe') {
      const uniteBy = Array.isArray(s.by) ? s.by : [];
      // With no field named, a duplicate is a row whose every column is the same.
      const by = keysOf(s.by).length ? keysOf(s.by) : [...new Set(rows.flatMap(r => Object.keys(r)))];
      const seen = new Map<string, number>();
      const dropped: string[] = [];
      const same = s.any ? entities(rows, by) : null;
      rows = rows.filter((r, k) => {
        if (same) {
          if (same[k] === k) return true;
          dropped.push(`row ${k + 1} (${by.map(f => text(r[f])).join(' / ').slice(0, 50)}) is row ${same[k]! + 1}`);
          return false;
        }
        if (by.every(f => text(r[f]).trim() === '')) return true; // a row with no key cannot be called a duplicate
        const key = by.map(f => normalise(r[f], !!s.loose)).join('\u0001');
        if (seen.has(key)) { dropped.push(`row ${k + 1} (${by.map(f => text(r[f])).join(' / ').slice(0, 50)}) repeats row ${seen.get(key)! + 1}`); return false; }
        seen.set(key, k);
        return true;
      });
      notes.push(`${at}: kept ${rows.length}, dropped ${before - rows.length} duplicate(s) by ${by.join(s.any ? ' or ' : '+')}${s.loose && !s.any ? ' (loose)' : ''}${dropped.length ? `: ${dropped.slice(0, 15).join('; ')}${dropped.length > 15 ? '; ...' : ''}` : ''}`);
      // Matching on every field at once leaves the same company written differently apart, silently: the reader then guessed the count (live, 2026-12-24).
      if (!s.any && uniteBy.length > 1) {
        const apart = new Set(entities(rows, uniteBy)).size;
        if (apart < rows.length) notes.push(`note: these ${rows.length} rows differ in at least one of ${uniteBy.join(', ')}, but matched on ANY of them they are ${apart} distinct ones. For the same company or person written differently, use "any": true.`);
      }
    } else if (s.op === 'filter') {
      if (!s.field) throw new Error(`${at}: field is required`);
      rows = rows.filter(r => passes(r, s));
      notes.push(`${at}: ${s.field} ${s.test}${s.value !== undefined ? ` ${JSON.stringify(s.value)}` : ''} keeps ${rows.length} of ${before}`);
    } else if (s.op === 'sort') {
      const by = keysOf(s.by);
      if (!by.length) throw new Error(`${at}: by names the field or fields to sort on`);
      const dir = s.order === 'desc' ? -1 : 1;
      rows = rows.map((r, k) => ({ r, k })).sort((x, y) => {
        for (const f of by) {
          const a = x.r[f], b = y.r[f];
          const na = num(a), nb = num(b);
          const c = Number.isFinite(na) && Number.isFinite(nb) && text(a).trim() !== '' && text(b).trim() !== '' ? na - nb : text(a).localeCompare(text(b), undefined, { sensitivity: 'base', numeric: true });
          if (c) return c * dir;
        }
        return x.k - y.k;
      }).map(x => x.r);
      notes.push(`${at}: sorted ${rows.length} rows by ${by.join(', ')} ${dir === 1 ? 'ascending' : 'descending'}`);
    } else if (s.op === 'pick') {
      const f = (s.fields ?? []).map(String);
      if (!f.length) throw new Error(`${at}: fields lists the columns to keep`);
      rows = rows.map(r => Object.fromEntries(f.map(k => [k, r[k] ?? ''])) as Row);
      notes.push(`${at}: columns ${f.join(', ')}`);
    } else if (s.op === 'template') {
      if (!s.as || typeof s.text !== 'string') throw new Error(`${at}: as (the new column) and text (with {field} placeholders) are required`);
      const missing = new Set<string>();
      rows = rows.map(r => ({ ...r, [s.as!]: s.text!.replace(/\{([^{}]+)\}/g, (_m, k: string) => { if (!(k in r)) missing.add(k); return text(r[k]); }) }));
      if (missing.size) throw new Error(`${at}: the rows have no field ${[...missing].map(m => `"${m}"`).join(', ')}`);
      notes.push(`${at}: column ${s.as} filled for ${rows.length} rows`);
    } else if (s.op === 'group') {
      const by = keysOf(s.by);
      if (!by.length) throw new Error(`${at}: by names the field or fields to group on`);
      const counts = new Map<string, { key: Row; n: number; rows: Row[] }>();
      const same = s.any ? entities(rows, by) : null;
      for (const [i, r] of rows.entries()) {
        const k = same ? String(same[i]) : by.map(f => (s.loose ? normalise(r[f], true) : text(r[f]))).join('\u0001');
        const hit = counts.get(k);
        if (hit) hit.n++, hit.rows.push(r); else counts.set(k, { key: Object.fromEntries(by.map(f => [f, r[f] ?? ''])) as Row, n: 1, rows: [r] });
      }
      // Numbers in the named fields are totalled per group, so no sum is ever added up by the model.
      const totals = keysOf(s.fields);
      for (const g of counts.values()) {
        const members = g.rows;
        for (const f of totals) {
          const ns = members.filter(r => text(r[f]).trim() !== '').map(r => num(r[f])).filter(Number.isFinite).sort((a, b) => a - b);
          Object.assign(g.key, ns.length ? { [`${f}_sum`]: round(ns.reduce((a, b) => a + b, 0)), [`${f}_avg`]: round(ns.reduce((a, b) => a + b, 0) / ns.length), [`${f}_median`]: round((ns[(ns.length - 1) >> 1]! + ns[ns.length >> 1]!) / 2), [`${f}_min`]: ns[0]!, [`${f}_max`]: ns[ns.length - 1]! } : {});
        }
      }
      groups = [...counts.values()].sort((a, b) => b.n - a.n).map(g => ({ ...(g.key as Record<string, string | number>), count: g.n }));
      notes.push(`${at}: ${groups.length} group(s) by ${by.join(s.any ? ' or ' : '+')}`);
    } else if (s.op === 'validate') {
      const fields = [...keysOf(s.fields), ...(s.field ? [s.field] : [])];
      if (!fields.length || !s.kind || !SHAPES[s.kind]) throw new Error(`${at}: field (or fields) and kind (email, url, phone, number or notempty) are required`);
      const bad: string[] = [];
      const ok = rows.filter((r, k) => {
        const failing = fields.filter(f => !SHAPES[s.kind!]!(text(r[f]).trim()));
        if (failing.length) bad.push(`row ${k + 1} ${failing.map(f => `${f}=${JSON.stringify(text(r[f]).slice(0, 40))}`).join(', ')}`);
        return !failing.length;
      });
      if (s.drop) rows = ok;
      notes.push(`${at}: ${before - ok.length} of ${before} rows have a ${fields.join('/')} that is not a valid ${s.kind}${s.drop ? ' and were dropped' : ' (kept; add drop true to remove them)'}${bad.length ? `: ${bad.slice(0, 15).join('; ')}${bad.length > 15 ? `; and ${bad.length - 15} more` : ''}` : ''}`);
    } else if (s.op === 'check') {
      // The four data tests of dbt (Apache-2.0): unique, not null, accepted values, relationships. Rows are reported, never changed.
      const field = s.field;
      if (!field) throw new Error(`${at}: field is the column to test`);
      const filled = rows.map((r, k) => ({ v: text(r[field]).trim(), k })).filter(x => x.v !== '');
      const list = (xs: string[]) => `${xs.slice(0, 15).join('; ')}${xs.length > 15 ? `; and ${xs.length - 15} more` : ''}`;
      const found: string[] = [`${rows.length - filled.length} empty`];
      const seen = new Map<string, number[]>();
      for (const x of filled) seen.set(normalise(x.v, !!s.loose), [...(seen.get(normalise(x.v, !!s.loose)) ?? []), x.k + 1]);
      const repeats = [...seen].filter(([, at]) => at.length > 1).map(([v, at]) => `${v.slice(0, 40)} in rows ${at.join(', ')}`);
      found.push(repeats.length ? `repeated: ${list(repeats)}` : 'all unique');
      if (s.values?.length) {
        const allowed = new Set(s.values.map(v => normalise(v, !!s.loose)));
        const bad = filled.filter(x => !allowed.has(normalise(x.v, !!s.loose))).map(x => `row ${x.k + 1} ${JSON.stringify(x.v.slice(0, 40))}`);
        found.push(bad.length ? `not an accepted value: ${list(bad)}` : 'every value accepted');
      }
      if (Array.isArray(s.with)) {
        const other = keysOf(s.by)[0] ?? field;
        const there = new Set(s.with.map(r => normalise(r[other], !!s.loose)));
        const orphans = filled.filter(x => !there.has(normalise(x.v, !!s.loose))).map(x => `row ${x.k + 1} ${JSON.stringify(x.v.slice(0, 40))}`);
        found.push(orphans.length ? `missing from the other list: ${list(orphans)}` : 'every value is in the other list');
      }
      notes.push(`${at}: ${field}: ${found.join('. ')}`);
    } else if (s.op === 'profile') {
      // What each column holds, before anything is computed from it (the type detection order follows DuckDB's CSV sniffer, MIT).
      const columns = [...new Set(rows.flatMap(r => Object.keys(r)))];
      for (const c of columns) {
        const values = rows.map(r => text(r[c]).trim()).filter(Boolean);
        const all = (test: (v: string) => boolean) => values.length > 0 && values.every(test);
        const type = !values.length ? 'empty'
          : all(v => /^(true|false|yes|no)$/i.test(v)) ? 'yes/no'
          : !values.some(v => /^0\d/.test(v)) && all(v => /^[+-]?(0|[1-9][\d,]*)$/.test(v)) ? 'whole number'
          : values.some(v => /^0\d/.test(v)) && all(v => /^\d+$/.test(v)) ? 'code with leading zeros (keep as text)'
          : all(v => /^[+-]?\d[\d,]*\.?\d*$/.test(v)) ? 'number'
          : all(v => /^\d{4}-\d{2}-\d{2}/.test(v)) ? 'date'
          : all(v => /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(v)) ? (values.some(v => Number(v.split(/[/.]/)[0]) > 12) ? 'date, day first' : values.some(v => Number(v.split(/[/.]/)[1]) > 12) ? 'date, month first' : 'date, day/month order unclear (ask before comparing)')
          : all(SHAPES.email!) ? 'email' : 'text';
        const numbers = /number/.test(type) ? values.map(num).filter(Number.isFinite) : [];
        const range = numbers.length ? `, ${Math.min(...numbers)} to ${Math.max(...numbers)}` : '';
        notes.push(`${at}: ${c}: ${type}, ${rows.length - values.length} empty, ${new Set(values).size} different${range}`);
      }
    } else if (s.op === 'join') {
      const by = keysOf(s.by);
      if (!by.length || !Array.isArray(s.with)) throw new Error(`${at}: by names the key field or fields and with is the other list of rows`);
      const keyOf = (r: Row) => by.map(f => normalise(r[f], !!s.loose)).join('\u0001');
      const other = new Map<string, Row[]>();
      for (const r of s.with) other.set(keyOf(r), [...(other.get(keyOf(r)) ?? []), r]);
      let unmatched = 0;
      rows = rows.flatMap(r => {
        const found = other.get(keyOf(r));
        if (!found) { unmatched++; return [r]; }
        return found.map(o => ({ ...o, ...r }));
      });
      notes.push(`${at}: joined on ${by.join('+')}: ${rows.length} rows${unmatched ? `, ${unmatched} with no match kept as they were` : ''}`);
    } else if (s.op === 'reconcile') {
      // Two lists matched by key (excel-ops' strict matching rule: a key that fits several records is a question for the person, never a guess).
      const by = keysOf(s.by);
      if (!by.length || !Array.isArray(s.with)) throw new Error(`${at}: by names the key field or fields and with is the other list of rows`);
      const keyOf = (r: Row) => by.map(f => normalise(r[f], !!s.loose)).join('\u0001');
      const other = new Map<string, Row[]>();
      for (const r of s.with) other.set(keyOf(r), [...(other.get(keyOf(r)) ?? []), r]);
      const mine = new Map<string, number>();
      for (const r of rows) mine.set(keyOf(r), (mine.get(keyOf(r)) ?? 0) + 1);
      const tally = { match: 0, differs: 0, only_here: 0, ambiguous: 0, only_other: 0 };
      const out: Row[] = rows.map(r => {
        const key = keyOf(r), found = other.get(key) ?? [];
        const blank = by.every(f => text(r[f]).trim() === '');
        let status: keyof typeof tally = 'match', differences = '';
        if (blank || found.length > 1 || (found.length && mine.get(key)! > 1)) status = 'ambiguous';
        else if (!found.length) status = 'only_here';
        else {
          const theirs = found[0]!;
          const fields = keysOf(s.fields).length ? keysOf(s.fields) : Object.keys(r).filter(f => f in theirs && !by.includes(f));
          const differing = fields.filter(f => {
            const a = text(r[f]).trim(), b = text(theirs[f]).trim();
            return !(a === b || (a && b && num(a) === num(b)) || (s.loose && normalise(a, true) === normalise(b, true)));
          });
          if (differing.length) { status = 'differs'; differences = differing.map(f => `${f}: ${text(r[f])} -> ${text(theirs[f])}`).join('; '); }
        }
        tally[status]++;
        return { ...r, match_status: status, differences };
      });
      for (const r of s.with) if (!mine.has(keyOf(r))) { out.push({ ...r, match_status: 'only_other', differences: '' }); tally.only_other++; }
      rows = out;
      notes.push(`${at}: by ${by.join('+')}: ${tally.match} match, ${tally.differs} differ, ${tally.only_here} only in rows, ${tally.only_other} only in with, ${tally.ambiguous} ambiguous${tally.ambiguous ? ' (ask the person, do not guess)' : ''}`);
    } else if (s.op === 'csv') {
      csv = toCsv(rows, keysOf(s.fields));
      notes.push(`${at}: ${rows.length} rows written as CSV below`);
    } else if (s.op === 'pay') {
      // pay written as text ("$25-$30 an hour", "£45k a year") becomes numbers that compare: minimum, maximum, period, currency and the yearly equivalent
      if (!s.field) throw new Error(`${at}: field names the column that holds the pay text`);
      const p = s.as || 'pay';
      let read = 0;
      rows = rows.map(r => {
        const x = parsePay(r[s.field!]);
        if (x) read++;
        return { ...r, [`${p}_min`]: x?.min ?? null, [`${p}_max`]: x?.max ?? null, [`${p}_interval`]: x?.interval ?? null, [`${p}_currency`]: x?.currency ?? null, [`${p}_year_min`]: x?.yearlyMin ?? null, [`${p}_year_max`]: x?.yearlyMax ?? null, [`${p}_guessed`]: x ? x.guessed : null, [`${p}_year`]: x ? Math.round(((x.yearlyMin ?? x.yearlyMax!) + (x.yearlyMax ?? x.yearlyMin!)) / 2) : null };
      });
      notes.push(`${at}: read the pay of ${read} of ${rows.length} rows from ${s.field} into ${p}_min, ${p}_max, ${p}_interval, ${p}_currency and the yearly ${p}_year_min/${p}_year_max and ${p}_year (one comparable figure: the middle of the range)${read < rows.length ? ` (${rows.length - read} had no amount and are empty)` : ''}`);
    } else if (s.op === 'derive') {
      const f = keysOf(s.fields);
      const run: Record<string, (a: number, b: number) => number> = { add: (a, b) => a + b, subtract: (a, b) => a - b, multiply: (a, b) => a * b, divide: (a, b) => a / b, percent: (a, b) => (a / b) * 100 };
      const calc = run[s.kind ?? ''];
      if (!s.as || !calc || f.length < 2) throw new Error(`${at}: as (the new column), kind (add, subtract, multiply, divide or percent) and fields (two or more) are required`);
      let blank = 0;
      rows = rows.map(r => {
        const ns = f.map(k => (text(r[k]).trim() === '' ? NaN : num(r[k])));
        const out = ns.slice(1).reduce(calc, ns[0]!);
        if (!Number.isFinite(out)) blank++;
        return { ...r, [s.as!]: Number.isFinite(out) ? round(out) : null };
      });
      notes.push(`${at}: column ${s.as} = ${f.join(` ${s.kind} `)}${blank ? ` (${blank} left empty: a value missing or divided by zero)` : ''}`);
    } else if (s.op === 'window') {
      // A figure worked over the rows in their order, restarting for each `by` group (the window functions of DuckDB and ClickHouse).
      const field = s.field, kind = s.kind;
      if (!field || !(kind === 'running' || kind === 'rank' || kind === 'share' || kind === 'change')) throw new Error(`${at}: field and kind (running, rank, share or change) are required; sort first for running and change`);
      const as = s.as || `${field}_${kind}`;
      const groupOf = (r: Row) => keysOf(s.by).map(k => text(r[k])).join('\u0001');
      const value = (r: Row) => (text(r[field]).trim() === '' ? NaN : num(r[field]));
      const members = new Map<string, number[]>();
      for (const r of rows) if (Number.isFinite(value(r))) members.set(groupOf(r), [...(members.get(groupOf(r)) ?? []), value(r)]);
      const total = new Map([...members].map(([k, ns]) => [k, ns.reduce((x, y) => x + y, 0)]));
      const ranks = new Map([...members].map(([k, ns]) => [k, [...ns].sort((x, y) => y - x)]));
      const sum = new Map<string, number>(), last = new Map<string, number>();
      rows = rows.map(r => {
        const g = groupOf(r), v = value(r);
        if (!Number.isFinite(v)) return { ...r, [as]: null };
        let out: number | null = null;
        if (kind === 'running') { sum.set(g, (sum.get(g) ?? 0) + v); out = sum.get(g)!; }
        else if (kind === 'rank') out = ranks.get(g)!.indexOf(v) + 1;
        else if (kind === 'share') out = total.get(g) ? (v / total.get(g)!) * 100 : null;
        else { out = last.has(g) ? v - last.get(g)! : null; last.set(g, v); }
        return { ...r, [as]: out === null ? null : round(out) };
      });
      notes.push(`${at}: column ${as} (${kind}${kind === 'rank' ? ', 1 is the largest' : kind === 'share' ? ', percent of the group total' : ''})`);
    } else if (s.op === 'pivot') {
      // One row per `by`, one column per value of `field`, totalling `fields` (or counting): DuckDB's PIVOT.
      const by = keysOf(s.by), across = s.field, of = keysOf(s.fields)[0];
      if (!by.length || !across) throw new Error(`${at}: by names the row key, field the column whose values become columns, fields (optional) the number to total`);
      const heads = [...new Set(rows.map(r => text(r[across]).trim() || '(blank)'))];
      if (heads.length > 50) throw new Error(`${at}: ${across} has ${heads.length} different values, too many to be columns; group instead`);
      const out = new Map<string, Row>();
      for (const r of rows) {
        const key = by.map(f => text(r[f])).join('\u0001');
        const row = out.get(key) ?? (Object.fromEntries([...by.map(f => [f, r[f] ?? '']), ...heads.map(h => [h, 0])]) as Row);
        const head = text(r[across]).trim() || '(blank)';
        const add = of ? num(r[of]) : 1;
        row[head] = round(Number(row[head]) + (Number.isFinite(add) ? add : 0));
        out.set(key, row);
      }
      rows = [...out.values()];
      notes.push(`${at}: ${rows.length} rows by ${by.join('+')}, a column for each ${across} (${of ? `total of ${of}` : 'count'})`);
    } else if (s.op === 'append') {
      if (!Array.isArray(s.with)) throw new Error(`${at}: with is the list of rows to add`);
      rows = [...rows, ...s.with.map(r => ({ ...r }))];
      notes.push(`${at}: added ${s.with.length}, now ${rows.length} rows`);
    } else if (s.op === 'limit') {
      const n = Math.floor(Number(s.n));
      if (!(n >= 0)) throw new Error(`${at}: n is a number of rows to keep`);
      const by = keysOf(s.by);
      if (by.length) {
        // The first n of each group (ClickHouse's LIMIT BY): the best one per company after a sort.
        const kept = new Map<string, number>();
        rows = rows.filter(r => { const g = by.map(f => normalise(r[f], !!s.loose)).join('\u0001'); kept.set(g, (kept.get(g) ?? 0) + 1); return kept.get(g)! <= n; });
      } else rows = rows.slice(0, n);
      notes.push(`${at}: first ${n}${by.length ? ` of each ${by.join('+')}` : ''}: ${rows.length} of ${before}`);
    }
  }
  return { rows, notes, ...(groups ? { groups } : {}), ...(csv !== undefined ? { csv } : {}) };
}

export const DATA_OPS_TOOL = {
  name: 'data_ops',
  source: 'agent' as const,
  group: 'working' as const,
  description:
    'Exact list work on rows you collected: dedupe, filter, sort, pick, template, group, limit, validate (field, kind email|url|phone|number|notempty, optional drop), check (field: empties and repeats; values: the accepted ones; with and by: every value must exist in the other list), profile (each column type, empties, distinct values and range: run it first on data you have not seen), pay (field: the pay text of a job or price list becomes pay_min, pay_max, pay_interval, pay_currency and the yearly equivalents; as: column prefix); filter tests include in (value list) and between ([low, high]), and dates written year first compare as dates; group (by, optional fields to total) counts and gives sum, avg, median, min and max; for lists where one company or person is written in different ways, dedupe or group with by set to every identifying column and any true: rows sharing any one of them (website or email or name, spelling differences ignored) are one; derive (as, kind add|subtract|multiply|divide|percent, fields) makes a computed column; window (field, kind running|rank|share|change, optional by) works over the sorted rows; pivot (by, field: becomes columns, fields: number to total); append (with: more rows); limit n with by keeps n per group; join (by: key, with: the other rows) adds their columns; reconcile (by: key, with: the other rows, optional fields) marks each row match, differs, only_here, only_other or ambiguous; it reports every row it drops. steps run in order, e.g. [{"op":"dedupe","by":"email","loose":true},{"op":"filter","field":"country","test":"eq","value":"UK"},{"op":"sort","by":"score","order":"desc"}]; template needs as and text with {field}; csv (optional fields) ends the steps with the rows as CSV text to paste in your answer or save_file.',
  parameters: {
    type: 'object',
    properties: {
      rows: { type: 'array', maxItems: MAX_ROWS, items: { type: 'object' }, description: 'Leave out to work on the rows of the last extract_rows (or the result of your last data_ops)' },
      table: { type: 'integer', minimum: 1, description: 'With rows left out: which table of the last extract_rows (default 1)' },
      steps: { type: 'array', maxItems: MAX_STEPS, items: { type: 'object', properties: { op: { type: 'string', enum: [...OPS] } }, required: ['op'] } },
    },
    required: ['steps'],
    additionalProperties: false,
  },
};

export function runDataOpsTool(args: { rows?: Row[]; table?: number; steps?: DataStep[] }, working?: { tables: Row[][]; current?: Row[] }): { text: string; isError: boolean; rows?: Row[] } {
  try {
    const base = Array.isArray(args.rows) ? args.rows : args.table ? working?.tables[args.table - 1] : (working?.current ?? working?.tables[0]);
    if (!base) throw new Error('there are no rows yet: pass rows, or call extract_rows on the page first');
    const out = runDataOps(base, args.steps as DataStep[]);
    const shown = out.groups ?? out.rows;
    if (out.csv !== undefined) return { text: `${out.notes.join('\n')}\n${out.csv.slice(0, 200_000)}${out.csv.length > 200_000 ? '\n... cut' : ''}`, isError: false, rows: out.rows };
    const body = shown.slice(0, 150).map(r => JSON.stringify(r)).join('\n');
    return {
      text: `${out.notes.join('\n')}\nresult: ${out.groups ? `${out.groups.length} groups` : `${out.rows.length} rows`}\n${body}${shown.length > 150 ? `\n... ${shown.length - 150} more not shown` : ''}`,
      isError: false,
      rows: out.rows,
    };
  } catch (error) {
    return { text: `error: ${error instanceof Error ? error.message : String(error)}`, isError: true };
  }
}
