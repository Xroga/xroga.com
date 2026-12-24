/**
 * What an app returned, handled as data and not as text, so that the model is asked less often and is never asked to count:
 * further pages of a list are followed here, figures are worked out over every item, a list is written as a compact table,
 * and a list too long to show is searched with a small query the model writes. Nothing here runs code: a query is data and
 * only these steps exist. The ideas are Nango's paging and stored results and GitHub's table output; the code is Xroga's own.
 */
import { itemsIn } from './newItems.js';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
const filled = (value: unknown): value is string | number => (typeof value === 'string' && value.trim() !== '') || typeof value === 'number';

/* ---------- Pages ---------- */

const CURSOR_FIELDS = ['nextpagetoken', 'nextcursor', 'nextpagecursor', 'nexttoken', 'continuationtoken', 'nextmarker', 'endcursor', 'nextoffset', 'nextpage', 'after', 'cursor', 'offset'];
/** Fields that say only where this page is, unless something beside them says that there is more. */
const NEEDS_MORE = new Set(['endcursor', 'cursor', 'offset']);
const MORE = ['hasmore', 'hasnextpage', 'hasnext', 'moreavailable', 'istruncated'];
const TOKEN_ARGUMENTS = ['pagetoken', 'nextpagetoken', 'cursor', 'nextcursor', 'pagecursor', 'startcursor', 'aftercursor', 'after', 'continuationtoken', 'nexttoken', 'starttoken', 'marker'];

/**
 * Characters nobody sees: a mail or a comment can carry orders in them that the person never reads but a model does. Joiners and
 * direction marks stay, because Hindi, Urdu, Persian, Arabic and emoji are written with them (the rule of GitHub's MCP server, MIT; written here).
 */
export const visible = (text: string): string => text.replace(/[\u00AD\u180E\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/gu, '');

/**
 * Mail bodies and file contents come encoded (base64) from many apps. What is text is turned back into text, and the bytes of a
 * picture or file are named by their size, so no model reads or is charged for characters that say nothing (the rule of mcp-use's
 * tool results, MIT; written here).
 */
export function decoded(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    if (value.length < 400) return visible(value);
    const body = value.replace(/^data:[\w.+/-]*(?:;[\w=-]+)*;base64,/, '');
    if (!/^[A-Za-z0-9+/_\r\n-]+={0,2}\s*$/.test(body)) return visible(value);
    const bytes = Buffer.from(body, 'base64');
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!/[\x00-\x08\x0e-\x1f\x7f]/.test(text) && /\s/.test(text)) return visible(text);
    } catch { /* not text: the bytes of a file */ }
    // One long word of letters alone is somebody's text, not a file.
    return /\d/.test(body) && /[a-z]/.test(body) && /[A-Z]/.test(body) ? `[file contents, ${Math.max(1, Math.round(bytes.length / 1024))} KB, not shown]` : value;
  }
  if (!value || typeof value !== 'object' || depth > 40) return value;
  if (Array.isArray(value)) return value.map((item) => decoded(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decoded(item, depth + 1)]));
}

/** The arguments of the next page of this same read, or nothing when this was the last one or the app does not say. */
export function nextPage(schema: unknown, args: Json, answer: unknown): Json | undefined {
  const fields = isObject(schema) && isObject(schema.properties) ? Object.keys(schema.properties) : [];
  // A tool that takes any parameter takes the ones its own next address names.
  const open = isObject(schema) && schema.additionalProperties === true;
  if (!fields.length && !open) return undefined;
  const argument = (...names: string[]) => { for (const name of names) { const found = fields.find((one) => plain(one) === name); if (found) return found; } return undefined; };
  const items = itemsIn(answer);
  const found = new Map<string, string | number>();
  let more: boolean | undefined, link: string | undefined;
  const visit = (value: unknown, depth: number) => {
    if (!isObject(value) || depth > 6) return;
    for (const [key, inner] of Object.entries(value)) {
      const name = plain(key);
      if (MORE.includes(name) && typeof inner === 'boolean') more = more || inner;
      else if (CURSOR_FIELDS.includes(name) && filled(inner) && !found.has(name)) found.set(name, inner);
      else if ((name === 'next' || name === 'nextlink' || name === 'odatanextlink' || name === 'nexturl') && typeof inner === 'string' && inner.includes('=')) link ??= inner;
      else if (isObject(inner)) visit(inner, depth + 1);
    }
  };
  visit(answer, 0);
  if (more === false) return undefined;
  if (link) {
    const values = new URLSearchParams(link.slice(link.indexOf('?') + 1)), next = { ...args };
    let changed = false;
    for (const [key, value] of values) {
      const into = fields.find((one) => plain(one) === plain(key)) ?? (open ? key : undefined);
      if (into && /page|cursor|token|offset|after|start|skip/i.test(key) && String(args[into] ?? '') !== value) { next[into] = value; changed = true; }
    }
    if (changed) return next;
  }
  for (const name of CURSOR_FIELDS) {
    const value = found.get(name);
    if (value === undefined || (NEEDS_MORE.has(name) && !more)) continue;
    const numbered = typeof value === 'number' || /^\d{1,9}$/.test(value);
    const into = name === 'nextoffset' || name === 'offset' ? argument('offset', 'skip', 'start', 'startat')
      : name === 'nextpage' && numbered ? argument('page', 'pagenumber') ?? argument(...TOKEN_ARGUMENTS)
      : argument(name, name.replace(/^next/, ''), ...TOKEN_ARGUMENTS);
    if (into && String(args[into] ?? '') !== String(value)) return { ...args, [into]: value };
  }
  const last = items?.at(-1);
  if (more) {
    const after = argument('startingafter');
    if (after && isObject(last) && filled(last.id) && args[after] !== last.id) return { ...args, [after]: last.id };
  }
  // Numbered pages: there is another when the app says so, or when this one came back full.
  const page = argument('page', 'pagenumber'), size = argument('perpage', 'pagesize', 'limit', 'maxresults', 'count');
  const asked = size ? Number(args[size] ?? ((schema as Json).properties as Record<string, Json>)[size]?.default) : NaN;
  if (items?.length && (more || (Number.isFinite(asked) && asked > 0 && items.length >= asked))) {
    if (page) return { ...args, [page]: Number(args[page] ?? 1) + 1 };
    const offset = argument('offset', 'skip', 'startat');
    if (offset) return { ...args, [offset]: Number(args[offset] ?? 0) + items.length };
  }
  return undefined;
}

/** The first page with the items of every page in it. */
export function joinPages(pages: readonly unknown[]): unknown {
  const first = pages[0], own = itemsIn(first);
  if (pages.length < 2 || !own) return first;
  const all = pages.flatMap((page) => itemsIn(page) ?? []);
  const put = (value: unknown): unknown => value === own ? all : isObject(value) ? Object.fromEntries(Object.entries(value)
    .filter(([key, inner]) => !(filled(inner) && CURSOR_FIELDS.includes(plain(key))) && !MORE.includes(plain(key))).map(([key, inner]) => [key, put(inner)])) : value;
  return put(first);
}

/* ---------- Tables ---------- */

const NESTING = 4;
/** One item as a row: `customer.name` for a field inside a field. A list inside an item stays as it is. */
export function flat(item: unknown): Json {
  if (!isObject(item)) return { value: item };
  const row: Json = {};
  const visit = (value: Json, at: string, depth: number) => { for (const [key, inner] of Object.entries(value)) {
    const name = at ? `${at}.${key}` : key;
    if (isObject(inner) && depth < NESTING && Object.keys(inner).length) visit(inner, name, depth + 1); else row[name] = inner;
  } };
  visit(item, '', 0);
  return row;
}
const cell = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
export function table(rows: readonly Json[]): string {
  const empty = (value: unknown) => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length) || (isObject(value) && !Object.keys(value).length);
  const names = [...new Set(rows.flatMap((row) => Object.keys(row).filter((name) => !empty(row[name]))))];
  return [names.map(cell).join(','), ...rows.map((row) => names.map((name) => cell(row[name])).join(','))].join('\n');
}

/** The answer in as few characters as say all of it: its list as a table when that is shorter, everything around it as JSON. */
export function readable(answer: unknown): string {
  const whole = JSON.stringify(answer) ?? String(answer), items = itemsIn(answer);
  if (!items || items.length < 3 || !items.every(isObject)) return whole;
  const rows = table(items.map(flat));
  if (rows.length >= whole.length * 0.9) return whole;
  const around = answer === items ? '' : JSON.stringify(answer, (_key, value: unknown) => (value === items ? `the ${items.length} rows below` : value));
  return `${around ? `${around}\n` : ''}${items.length} rows, the first line names the columns:\n${rows}`;
}

/* ---------- Figures ---------- */

const NUMBER = /^-?(?:\d{1,3}(?:,\d{3})+|\d{1,15})(?:\.\d{1,10})?$/;
const numberOf = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value
  : typeof value === 'string' && NUMBER.test(value.trim()) ? Number(value.replace(/,/g, '')) : undefined;
const DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}.*)?$/;
const NOT_A_QUANTITY = /(?:^|[._])(?:id|ids|uid|gid|number|no|phone|zip|postcode|postal_code|year|index|position|ts|timestamp|version|code|lat|lng|latitude|longitude|sha)$|(?:Id|At|Timestamp|Number)$/;
/** Decimal money adds up without 0.30000000000000004. */
const tidy = (value: number) => Number(value.toPrecision(15));
const sum = (values: readonly number[]) => tidy(values.reduce((total, value) => total + value, 0));

/** Exact figures over every item, worked out here: how many, the totals, how many of each kind. Empty when there is nothing to add. */
export function figures(items: readonly unknown[]): string {
  if (items.length < 5 || !items.every(isObject)) return '';
  const rows = items.map(flat), names = [...new Set(rows.flatMap((row) => Object.keys(row)))], lines = [`There are exactly ${items.length} items.`];
  const kinds: string[] = [], amounts: string[] = [];
  for (const name of names) {
    const values = rows.map((row) => row[name]).filter((value) => value !== null && value !== undefined && value !== '');
    if (values.length < 2) continue;
    const numbers = values.map(numberOf);
    if (numbers.every((value): value is number => value !== undefined)) {
      if (NOT_A_QUANTITY.test(name)) continue;
      amounts.push(name);
      lines.push(`${name}: total ${sum(numbers)}, average ${tidy(Math.round(sum(numbers) / numbers.length * 1e4) / 1e4)}, lowest ${numbers.reduce((a, b) => Math.min(a, b))}, highest ${numbers.reduce((a, b) => Math.max(a, b))} (${numbers.length} values)`);
    } else if (values.every((value) => typeof value === 'string' && DATE.test(value))) {
      const sorted = (values as string[]).slice().sort();
      if (sorted[0] !== sorted.at(-1)) lines.push(`${name}: from ${sorted[0]} to ${sorted.at(-1)}`);
    } else if (values.every((value) => (typeof value === 'string' && value.length <= 60) || typeof value === 'boolean')) {
      const counts = new Map<string, number>();
      for (const value of values) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
      if (counts.size > 12 || counts.size > values.length / 2) continue;
      kinds.push(name);
      lines.push(`${name}: ${[...counts].sort((a, b) => b[1] - a[1]).map(([value, count]) => `${value} ${count}`).join(', ')}`);
    }
  }
  // A total means little when it adds currencies or states together, so each total is also given by kind.
  for (const kind of kinds.slice(0, 4)) for (const amount of amounts.slice(0, 4)) {
    const parts = new Map<string, number[]>();
    for (const row of rows) { const value = numberOf(row[amount]); if (value !== undefined && row[kind] !== null && row[kind] !== undefined && row[kind] !== '') { const key = String(row[kind]); parts.set(key, [...(parts.get(key) ?? []), value]); } }
    if (parts.size > 1) lines.push(`total ${amount} by ${kind}: ${[...parts].map(([key, values]) => `${key} ${sum(values)}`).join(', ')}`);
  }
  return lines.join('\n');
}

/** The rows of a table written as text, quoted cells included. */
function cellsOf(text: string, between: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false;
  for (let at = 0; at < text.length; at++) {
    const one = text[at]!;
    if (quoted) { if (one !== '"') value += one; else if (text[at + 1] === '"') { value += '"'; at++; } else quoted = false; }
    else if (one === '"' && value === '') quoted = true;
    else if (one === between) { row.push(value); value = ''; }
    else if (one === '\n') { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += one;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows.filter((cells) => cells.some((one) => one.trim()));
}

/** The exact figures of a table in a file: a CSV, or a sheet with a tab between its cells. Empty when it is not a table. */
export function tableFigures(text: string): string {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined);
  const between = ['\t', ',', ';', '|'].map((one) => [one, first.split(one).length] as const).sort((a, b) => b[1] - a[1])[0]!;
  if (between[1] < 2) return '';
  const [head, ...body] = cellsOf(text, between[0]);
  if (!head || body.length < 5 || head.filter((one) => one.trim()).length < 2 || head.some((one) => numberOf(one) !== undefined) || body.some((row) => row.length > head.length + 1)) return '';
  const names = head.map((one, index) => (one.trim() && head.findIndex((other) => other.trim() === one.trim()) === index ? one.trim() : `column ${index + 1}`));
  const items = body.map((row) => Object.fromEntries(names.map((name, index) => [name, row[index]?.trim() ?? ''])));
  // A last row that holds the sums of the rows above it is a total, in any language, and is not counted again.
  const last = items.at(-1)!, above = items.slice(0, -1);
  const totals = names.filter((name) => { const value = numberOf(last[name]); return value !== undefined && value !== 0 && above.every((row) => row[name] === '' || numberOf(row[name]) !== undefined) && Math.abs(above.reduce((all, row) => all + (numberOf(row[name]) ?? 0), 0) - value) < 0.011; });
  return totals.length ? `${figures(above)}\nThe last row holds totals and is not counted as an item.` : figures(items);
}

/* ---------- Queries ---------- */

export interface DataQuery {
  where?: Array<{ field: string; is: string; value?: unknown }>;
  group?: Array<{ field: string; by?: string }>;
  measures?: Array<{ do: string; field?: string }>;
  show?: string[];
  sort?: { field: string; descending?: boolean };
  take?: number;
}

export const QUERY_FORM = '{"queries":[{"where":[{"field":"a.b","is":"= | != | > | >= | < | <= | contains | in | empty | filled","value":"any value"}],"group":[{"field":"created","by":"day | week | month | year, for a date only"}],"measures":[{"do":"count | sum | average | lowest | highest | distinct","field":"amount"}],"show":["fields of the matching items, when no group or measure is asked"],"sort":{"field":"a field or a measure such as sum amount","descending":true},"take":50}]}';

const compare = (a: unknown, b: unknown): number => {
  const x = numberOf(a), y = numberOf(b);
  if (x !== undefined && y !== undefined) return x - y;
  const left = String(a ?? ''), right = String(b ?? '');
  // Two moments written with different offsets are compared as moments.
  if (DATE.test(left) && DATE.test(right) && left.length > 10 && right.length > 10) return Date.parse(left) - Date.parse(right);
  return DATE.test(left) && DATE.test(right) ? left.slice(0, 10).localeCompare(right.slice(0, 10)) : left.localeCompare(right);
};
const isEmpty = (value: unknown) => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
const holds = (value: unknown, is: string, wanted: unknown): boolean => {
  if (is === 'empty') return isEmpty(value);
  if (is === 'filled') return !isEmpty(value);
  if (is === 'in') return Array.isArray(wanted) && wanted.some((one) => holds(value, '=', one));
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  if (is === 'contains') return text.toLowerCase().includes(String(wanted ?? '').toLowerCase());
  const same = String(value ?? '').toLowerCase() === String(wanted ?? '').toLowerCase() || (!isEmpty(value) && !isEmpty(wanted) && compare(value, wanted) === 0);
  if (is === '=') return same;
  if (is === '!=') return !same;
  if (isEmpty(value)) return false;
  const order = compare(value, wanted);
  return is === '>' ? order > 0 : is === '>=' ? order >= 0 : is === '<' ? order < 0 : order <= 0;
};
const period = (value: unknown, by: string | undefined): string => {
  const text = String(value ?? '');
  if (!by || !DATE.test(text)) return typeof value === 'object' && value !== null ? JSON.stringify(value) : text;
  if (by !== 'week') return text.slice(0, by === 'year' ? 4 : by === 'month' ? 7 : 10);
  const day = new Date(`${text.slice(0, 10)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return `week of ${day.toISOString().slice(0, 10)}`;
};
const measured = (rows: readonly Json[], measure: { do: string; field?: string }): unknown => {
  if (measure.do === 'count') return measure.field ? rows.filter((row) => !isEmpty(row[measure.field!])).length : rows.length;
  const values = rows.map((row) => row[measure.field ?? '']).filter((value) => !isEmpty(value));
  if (measure.do === 'distinct') return new Set(values.map((value) => JSON.stringify(value))).size;
  if (measure.do === 'lowest' || measure.do === 'highest') return values.length ? values.reduce((a, b) => ((measure.do === 'lowest') === (compare(b, a) < 0) && compare(a, b) !== 0 ? b : a)) : null;
  const numbers = values.map(numberOf).filter((value): value is number => value !== undefined);
  return !numbers.length ? null : measure.do === 'sum' ? sum(numbers) : tidy(Math.round(sum(numbers) / numbers.length * 1e4) / 1e4);
};

const CONDITIONS = new Set(['=', '!=', '>', '>=', '<', '<=', 'contains', 'in', 'empty', 'filled']), MEASURES = new Set(['count', 'sum', 'average', 'lowest', 'highest', 'distinct']);

/** What is wrong with a query, in words the model can act on; nothing when it can be run. */
export function queryProblem(query: unknown, fields: ReadonlySet<string>): string | undefined {
  if (!isObject(query)) return 'each query must be an object.';
  const q = query as DataQuery;
  for (const [name, value] of Object.entries({ where: q.where, group: q.group, measures: q.measures, show: q.show })) if (value !== undefined && !Array.isArray(value)) return `${name} must be a list.`;
  for (const one of q.where ?? []) if (!CONDITIONS.has(one?.is)) return `"${String(one?.is)}" is not a condition; use one of ${[...CONDITIONS].join(', ')}.`;
  for (const one of q.measures ?? []) if (!MEASURES.has(one?.do) || (one.do !== 'count' && !one.field)) return `every measure needs one of ${[...MEASURES].join(', ')} and, except count, a field.`;
  const used = [...(q.where ?? []).map((one) => one.field), ...(q.group ?? []).map((one) => one?.field), ...(q.measures ?? []).flatMap((one) => one.field ?? []), ...(q.show ?? [])];
  const unknown = used.filter((name) => !fields.has(name));
  return unknown.length ? `there is no field ${[...new Set(unknown)].join(', ')}. The fields are: ${[...fields].slice(0, 200).join(', ')}.` : undefined;
}

export function runQuery(items: readonly unknown[], query: DataQuery): { rows: Json[]; matched: number } {
  const matching = items.map(flat).filter((row) => (query.where ?? []).every((one) => holds(row[one.field], one.is, one.value)));
  let rows: Json[];
  const measures = query.measures?.length ? query.measures : [{ do: 'count' }];
  const label = (one: { do: string; field?: string }) => (one.field ? `${one.do} ${one.field}` : one.do);
  if (query.group?.length || query.measures?.length) {
    const groups = new Map<string, { head: Json; rows: Json[] }>();
    for (const row of matching) {
      const head = Object.fromEntries((query.group ?? []).map((one) => [one.field, period(row[one.field], one.by)])), key = JSON.stringify(head);
      const group = groups.get(key) ?? { head, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
    if (!groups.size && !query.group?.length) groups.set('', { head: {}, rows: [] });
    rows = [...groups.values()].map((group) => ({ ...group.head, ...Object.fromEntries(measures.map((one) => [label(one), measured(group.rows, one)])) }));
  } else rows = query.show?.length ? matching.map((row) => Object.fromEntries([...new Set([...query.show!, ...(query.sort && query.sort.field in row ? [query.sort.field] : [])])].map((name) => [name, row[name]]))) : matching;
  if (query.sort?.field) { const { field, descending } = query.sort; rows = rows.slice().sort((a, b) => (isEmpty(a[field]) ? 1 : isEmpty(b[field]) ? -1 : (descending ? -1 : 1) * compare(a[field], b[field]))); }
  const take = Number(query.take);
  return { rows: Number.isInteger(take) && take > 0 ? rows.slice(0, take) : rows, matched: matching.length };
}

/** What a model needs to know to write a query: every field, what kind of value it holds and an example of it. */
export function shapeOf(items: readonly unknown[]): { fields: Set<string>; text: string } {
  const examples = new Map<string, unknown[]>();
  for (const item of items) for (const [name, value] of Object.entries(flat(item))) if (!isEmpty(value)) {
    const seen = examples.get(name) ?? [];
    if (seen.length < 3 && !seen.some((one) => JSON.stringify(one) === JSON.stringify(value))) seen.push(value);
    examples.set(name, seen);
  }
  return { fields: new Set(examples.keys()), text: [...examples].map(([name, values]) => `${name}: ${values.map((value) => (JSON.stringify(value) ?? '').slice(0, 80)).join(' | ')}`).join('\n') };
}
