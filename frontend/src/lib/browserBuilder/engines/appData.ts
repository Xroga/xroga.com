/**
 * The data side of a complete business app built from a definition: kinds of records, roles, stages, sums over linked
 * records, checks, rules and actions. The screens are in appView.ts, ready definitions in blueprints.ts.
 * The role rules here shape what a person is offered. Between people, the database must hold them: see appSql.
 */
import { calculate } from '../../../../../backend/src/ai/work/formula';
import { findDuplicates, matches, mergeRecords, type Conditions } from '../../../../../backend/src/ai/work/crm';
import { addDays, addMonths } from '../../../../../backend/src/ai/work/dates';

export type FieldSpec = string | {
  type?: string; label?: string; required?: boolean; unique?: boolean; choices?: string[]; to?: string;
  formula?: string; columns?: Record<string, FieldSpec>; value?: unknown; help?: string;
  /** Hidden from these roles. */
  hide?: string[];
  /** These roles see it but cannot change it. */
  lock?: string[];
  /** Earlier texts are kept and can be brought back. */
  versions?: boolean;
};
export type Field = {
  id: string; type: string; label: string; required: boolean; unique: boolean; choices: string[]; to: string;
  formula: string; columns: Field[]; value?: unknown; help: string; hide: string[]; lock: string[]; versions: boolean;
  /** Shown in the app's currency. */
  money?: boolean;
};
export type ActionSpec = {
  label: string; when?: Conditions; roles?: string[];
  /** Fields of this record to ask for before doing it. */
  ask?: string[];
  set?: Record<string, unknown>;
  /** A record to create; a text "{field}" takes this record's value, "{id}" its id. */
  make?: { kind: string; values: Record<string, unknown> };
  /** Counts each line of a lines field into a number of the linked record: goods leaving (by -1) or arriving (by 1). */
  adjust?: { lines: string; link: string; quantity: string; field: string; by: 1 | -1 };
};
export type KindSpec = {
  name?: string; one?: string; icon?: string; title?: string; fields: Record<string, FieldSpec>;
  stage?: { field?: string; steps: string[]; moves?: Array<[string, string, string[]?]>; limits?: Record<string, number> };
  /** A field the board is split across, one row of columns for each of its values. */
  lanes?: string;
  /** People may vote for records, or watch them and be told of changes. */
  vote?: boolean; watch?: boolean;
  /** Kinds whose records go along when one of these is duplicated, as with a project template. */
  copy?: string[];
  views?: string[]; date?: string; end?: string; actions?: ActionSpec[];
  /** No two records may share time: the same `who`, on the same day, within `minutes` of `time`. */
  noOverlap?: { day?: string; time?: string; minutes?: string | number; who?: string; ignore?: Conditions; from?: string; to?: string };
  /** Columns of a lines field that must add up to the same amount, as debit and credit do. */
  balance?: [string, string, string];
  /** A record that comes round again: `field` holds Weekly, Monthly or Yearly, `date` when the next one is. */
  repeat?: { field: string; date: string };
  /** The field that says when something is due, and the states in which nothing is due any more. */
  due?: string; done?: string[];
};
export type Tile = { title: string; show: 'count' | 'total' | 'chart' | 'list'; kind: string; field?: string; by?: string; where?: Conditions };
export type Rule = { on: 'add' | 'change'; kind: string; when?: Conditions; set?: Record<string, unknown>; make?: ActionSpec['make']; notify?: string };
export type AppSpec = {
  name: string; about?: string; currency?: string; language?: string; direction?: 'ltr' | 'rtl'; accent?: string;
  /** signup: a person may make their own account in this role, as a customer of a portal does. */
  roles?: Record<string, { name?: string; public?: boolean; signup?: boolean; can?: '*' | Record<string, string> }>;
  kinds: Record<string, KindSpec>;
  home?: Tile[]; rules?: Rule[]; seed?: Record<string, Array<Record<string, unknown>>>;
  /** The screens people outside use, without an account: a shop front or a booking page. */
  store?: { products: string; orders: string; price?: string; picture?: string; about?: string; stock?: string; coupons?: string;
    /** Sizes or colours of a product: the kind holding them and its link, name, price and stock fields. */
    variants?: { kind: string; product: string; name: string; price?: string; stock?: string };
    /** Pages staff write (title and text), linked from the shop front. */
    pages?: string };
  /** A counter screen for selling in person. */
  /** groups: the customers kind links to a group whose `off` field is a percent. */
  till?: { products: string; sales: string; price?: string; stock?: string; groups?: { customers: string; off: string } };
  /** Messages written from a record: {field} takes its value. They open in the person's own mail program. */
  letters?: Array<{ name: string; kind: string; to?: string; subject: string; body: string }>;
  /** Pages anybody may read, such as help articles, with a form to write in. */
  portal?: { articles: string; requests?: string };
  booking?: { bookings: string; services?: string; people?: string; days?: number[]; from?: string; to?: string; minutes?: number; away?: string };
  /** Kind holding quizzes: `questions` is a lines field with question, answer and choices (split by |). */
  learning?: { quizzes: string; results: string; lessons?: string };
  /** Any text of the app's own screens, to translate or reword. */
  words?: Record<string, string>;
};
export type Kind = {
  id: string; name: string; one: string; icon: string; title: string; fields: Field[]; views: string[]; date: string; end: string;
  stage?: { field: string; steps: string[]; moves?: Array<[string, string, string[]?]>; limits?: Record<string, number> }; lanes: string; vote: boolean; watch: boolean; copy: string[]; actions: ActionSpec[];
  noOverlap?: KindSpec['noOverlap']; balance?: KindSpec['balance']; repeat?: KindSpec['repeat']; due: string; done: string[];
};
export type Row = { id: string; owner: string; created: string; updated: string; history: Array<{ at: string; who: string; what: string; was?: Record<string, string> }>; votes?: string[]; watchers?: string[]; notes: Array<{ at: string; who: string; text: string }>; [field: string]: unknown };
export type Person = { id: string; name: string; role: string };
export type SavedView = { name: string; search: string; where: Record<string, string>; sort: string; down: boolean; view: string };
export type Paper = { company?: string; address?: string; footer?: string; logo?: string; layouts?: Record<string, { title: string; fields: string[]; accent: string; note: string }> };
export type State = { records: Record<string, Row[]>; people: Array<Person & { salt?: string; hash?: string }>; notices: Array<{ at: string; text: string; to?: string }>; stars?: Record<string, string[]>; seen?: Record<string, string[]>; paper?: Paper; counter: number; views?: Record<string, SavedView[]>; fields?: Record<string, Array<[string, string]>> };
export type Problem = { field: string; text: string };

const nice = (id: string) => id.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (first) => first.toUpperCase());
const RESERVED = new Set(['id', 'owner', 'created', 'updated', 'history', 'notes', 'votes', 'watchers', '__proto__', 'constructor', 'prototype']);

/** "text!", "money", "choice:Low|High", "link:clients", "formula:{qty}*{price}", "count:tasks.project", "total:payments.amount.invoice", "sum:items.qty*price". */
export function readField(id: string, spec: FieldSpec): Field {
  if (RESERVED.has(id)) throw new Error(`“${id}” cannot be a field name.`);
  const given = typeof spec === 'string' ? {} : spec;
  let text = typeof spec === 'string' ? spec : spec.type ?? (spec.formula ? 'formula' : spec.columns ? 'lines' : spec.choices ? 'choice' : spec.to ? 'link' : 'text');
  const colon = text.indexOf(':'), rest = colon < 0 ? '' : text.slice(colon + 1);
  if (colon >= 0) text = text.slice(0, colon);
  const marks = /[!*]*$/.exec(colon < 0 ? text : rest)![0];
  const type = text.replace(/[!*]+$/, ''), detail = rest.replace(/[!*]+$/, '');
  return {
    id, type, label: given.label ?? nice(id), required: given.required ?? marks.includes('!'), unique: given.unique ?? (type !== 'formula' && marks.includes('*')),
    choices: given.choices ?? (type === 'choice' || type === 'choices' ? detail.split('|').filter(Boolean) : []), to: given.to ?? (type === 'link' ? detail : ''),
    formula: given.formula ?? (['formula', 'sum', 'count', 'total'].includes(type) ? rest : ''),
    columns: given.columns ? Object.entries(given.columns).map(([key, value]) => readField(key, value)) : [], value: given.value, help: given.help ?? '', hide: given.hide ?? [], lock: given.lock ?? [], versions: given.versions ?? false,
  };
}

export function readApp(spec: AppSpec) {
  const kinds: Kind[] = Object.entries(spec.kinds).map(([id, kind]) => {
    const fields = Object.entries(kind.fields).map(([key, value]) => readField(key, value));
    const stage = kind.stage ? { ...kind.stage, field: kind.stage.field ?? 'stage' } : undefined;
    if (stage && !fields.some((field) => field.id === stage.field)) fields.push(readField(stage.field, { type: 'choice', choices: stage.steps }));
    const date = kind.date ?? fields.find((field) => field.type === 'date')?.id ?? '';
    const name = kind.name ?? nice(id);
    return {
      id, name, one: kind.one ?? name.replace(/ies$/, 'y').replace(/s$/, ''), icon: kind.icon ?? '▪', title: kind.title ?? fields[0]?.id ?? 'id', fields, stage, date, end: kind.end ?? '',
      views: kind.views ?? ['table', ...(stage ? ['board'] : []), ...(date ? ['calendar'] : []), ...(kind.end ? ['timeline'] : [])],
      lanes: kind.lanes ?? '', vote: kind.vote ?? false, watch: kind.watch ?? false, copy: kind.copy ?? [], actions: kind.actions ?? [], noOverlap: kind.noOverlap, balance: kind.balance, repeat: kind.repeat,
      due: kind.due ?? fields.find((field) => field.type === 'date' && /due|deadline|expires|until|followup|next/i.test(field.id))?.id ?? '', done: kind.done ?? ['Done', 'Paid', 'Closed', 'Solved', 'Cancelled', 'Won', 'Lost', 'Fixed', 'Delivered', 'Received'],
    };
  });
  for (const kind of kinds) for (const field of kind.fields) if (field.type === 'link' && !kinds.some((other) => other.id === field.to)) throw new Error(`${kind.id}.${field.id} links to “${field.to}”, which is not a kind.`);
  // A worked-out amount is money when it comes from money: price × quantity, what is owed, a total of payments.
  const money = new Set<Field>(), uses = (text: string, fields: Field[]) => fields.some((field) => money.has(field) && new RegExp(`\\b${field.id}\\b`).test(text));
  for (const kind of kinds) for (const field of kind.fields) for (const one of [field, ...field.columns]) if (one.type === 'money') money.add(one);
  for (let pass = 0; pass < 3; pass += 1) for (const kind of kinds) for (const field of kind.fields) {
    const [from = '', name = ''] = field.formula.split('.'), source = field.type === 'sum' ? kind.fields.find((one) => one.id === from)?.columns : kinds.find((one) => one.id === from)?.fields;
    if (field.type === 'formula' ? uses(field.formula, kind.fields) && !/[*/]\s*100\b.*\/\s*\{/.test(field.formula) : field.type === 'sum' ? uses(field.formula.slice(from.length + 1), source ?? []) : field.type === 'total' && source?.some((one) => one.id === name && money.has(one))) money.add(field);
  }
  for (const field of money) field.money = true;
  const roles = spec.roles && Object.keys(spec.roles).length ? spec.roles : { admin: { name: 'Admin', can: '*' as const } };
  return { ...spec, currency: spec.currency ?? 'USD', kinds, roles };
}
export type App = ReturnType<typeof readApp>;

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const emptyState = (): State => ({ records: {}, people: [], notices: [], counter: 0 });

export function createAppData(spec: AppSpec, options: { state?: State; now?: () => string; who?: Person; save?: (state: State) => void } = {}) {
  const app = readApp(spec);
  const state: State = options.state ? { ...emptyState(), ...options.state } : emptyState();
  const now = options.now ?? (() => new Date().toISOString());
  let who: Person = options.who ?? { id: 'owner', name: 'Owner', role: Object.keys(app.roles)[0]! };
  const changed = () => options.save?.(state);
  // Fields an admin added while using the app.
  const custom = (kindId: string, id: string, spec: string) => { const kind = app.kinds.find((one) => one.id === kindId); if (kind && !kind.fields.some((field) => field.id === id)) { const field = readField(id, spec.startsWith('choice') ? { type: spec, label: nice(id) } : spec); field.money = field.type === 'money'; kind.fields.push(field); } };
  for (const [kind, list] of Object.entries(state.fields ?? {})) for (const [id, spec] of list) custom(kind, id, spec);
  const kindOf = (id: string): Kind => { const kind = app.kinds.find((one) => one.id === id); if (!kind) throw new Error(`There is no kind “${id}”.`); return kind; };
  const rows = (id: string): Row[] => (state.records[id] ??= []);
  const find = (kind: string, id: unknown) => rows(kind).find((row) => row.id === id);

  /** May this person do this to that kind, and to this record? "own" limits seeing and changing to records they made. */
  function can(verb: 'see' | 'add' | 'edit' | 'delete', kind: string, record?: Row): boolean {
    const role = app.roles[who.role];
    if (!role?.can) return false;
    if (role.can === '*') return true;
    const words = (role.can[kind] ?? '').split(/[\s,]+/);
    if (!words.includes(verb) && !words.includes('all')) return false;
    return !words.includes('own') || !record || record.owner === who.id;
  }
  const visible = (kind: string) => rows(kind).filter((row) => can('see', kind, row));
  const fieldsFor = (kind: string) => kindOf(kind).fields.filter((field) => !field.hide.includes(who.role));

  /** A record with its worked-out fields. */
  function full(kind: string, record: Record<string, unknown>, depth = 0): Record<string, unknown> {
    const out: Record<string, unknown> = { ...record };
    for (const field of kindOf(kind).fields) {
      if (!field.formula) continue;
      try {
        if (field.type === 'formula') out[field.id] = calculate(field.formula, (name) => out[name] ?? '', now().slice(0, 10));
        else if (field.type === 'sum') {
          const dot = field.formula.indexOf('.'), lines = (out[field.formula.slice(0, dot)] ?? []) as Array<Record<string, unknown>>, expression = field.formula.slice(dot + 1);
          out[field.id] = round(lines.reduce((sum, line) => sum + (Number(calculate(expression.replace(/[{}]/g, '').replace(/[A-Za-z_]\w*(?!\w*\s*\()/g, '{$&}'), (name) => line[name] || 0)) || 0), 0));
        } else {
          const parts = field.formula.split('.'), from = parts[0]!, link = parts.at(-1)!;
          const linked = depth > 2 ? [] : rows(from).filter((row) => row[link] === record.id);
          out[field.id] = field.type === 'count' ? linked.length : round(linked.reduce((sum, row) => sum + (Number(full(from, row, depth + 1)[parts[1]!]) || 0), 0));
        }
      } catch { out[field.id] = ''; }
    }
    return out;
  }
  const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

  const title = (kind: string, id: unknown): string => {
    const record = find(kind, id);
    return record ? String(full(kind, record)[kindOf(kind).title] ?? record.id) : '';
  };
  const show = (field: Field, value: unknown): string => {
    if (value === undefined || value === null || value === '') return '';
    if (field.type === 'link') return title(field.to, value) || '(removed)';
    if (field.type === 'person') return state.people.find((person) => person.id === value)?.name ?? String(value);
    if (field.money) {
      try { return new Intl.NumberFormat(app.language, { style: 'currency', currency: app.currency }).format(Number(value)); } catch { return String(value); }
    }
    if (field.type === 'yes') return value ? '✓' : '—';
    if (field.type === 'lines') return `${(value as unknown[]).length} ×`;
    if (field.type === 'choices' || field.type === 'tags') return (value as string[]).join(', ');
    if (field.type === 'file' || field.type === 'sign') return (value as { name?: string }).name ?? 'file';
    return String(value);
  };

  function clean(field: Field, value: unknown): unknown {
    if (value === undefined || value === null) return '';
    if (field.type === 'number' || field.type === 'money') return value === '' ? '' : Number.isFinite(Number(value)) ? Number(value) : String(value);
    if (field.type === 'yes') return value === true || /^(1|true|yes|on|✓)$/i.test(String(value));
    if (field.type === 'lines') return Array.isArray(value) ? value.map((line) => Object.fromEntries(field.columns.map((column) => [column.id, clean(column, (line as Record<string, unknown>)[column.id])]))) : [];
    if (field.type === 'choices' || field.type === 'tags') return Array.isArray(value) ? value.map(String) : String(value).split(',').map((one) => one.trim()).filter(Boolean);
    return typeof value === 'string' ? value.trim() : value;
  }
  const isEmpty = (value: unknown) => value === '' || value === undefined || value === null || (Array.isArray(value) && !value.length);

  function check(kindId: string, values: Record<string, unknown>, id?: string): Problem[] {
    const kind = kindOf(kindId), out: Problem[] = [];
    const bad = (field: Field, text: string) => out.push({ field: field.id, text: `${field.label}: ${text}` });
    for (const field of kind.fields) {
      if (field.formula) continue;
      const value = values[field.id];
      if (isEmpty(value)) { if (field.required) bad(field, 'needed'); continue; }
      const text = String(value);
      if ((field.type === 'number' || field.type === 'money') && typeof value !== 'number') bad(field, 'must be a number');
      if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) bad(field, 'is not an email address');
      if (field.type === 'phone' && !/^[+()\d\s.-]{5,}$/.test(text)) bad(field, 'is not a phone number');
      if (field.type === 'url' && !/^https?:\/\/\S+$/i.test(text)) bad(field, 'must start with http:// or https://');
      if (field.type === 'date' && (!/^\d{4}-\d\d-\d\d$/.test(text) || Number.isNaN(Date.parse(text)))) bad(field, 'is not a date');
      if (field.type === 'choice' && field.choices.length && !field.choices.includes(text)) bad(field, 'is not one of the choices');
      if (field.type === 'link' && !find(field.to, value)) bad(field, 'no longer exists');
      if (field.unique && rows(kindId).some((row) => row.id !== id && String(row[field.id]).toLowerCase() === text.toLowerCase())) bad(field, 'is already used');
      if (field.type === 'lines') (value as Array<Record<string, unknown>>).forEach((line, at) => {
        for (const column of field.columns) if (column.required && isEmpty(line[column.id])) bad(field, `line ${at + 1} needs ${column.label}`);
      });
    }
    const date = values[kind.date], end = values[kind.end];
    if (kind.end && date && end && String(end) < String(date)) out.push({ field: kind.end, text: 'The end is before the start.' });
    if (kind.balance) {
      const [lines, one, other] = kind.balance;
      const sum = (column: string) => Math.round(((values[lines] ?? []) as Array<Record<string, unknown>>).reduce((total, line) => total + (Number(line[column]) || 0), 0) * 100);
      if (sum(one) !== sum(other)) out.push({ field: lines, text: `The two sides differ by ${Math.abs(sum(one) - sum(other)) / 100}.` });
    }
    const overlap = kind.noOverlap;
    // Hire and rent: the same thing cannot be out twice over any of the same days.
    if (overlap?.from && overlap.to && values[overlap.from] && values[overlap.to] && !(overlap.ignore && matches(values, overlap.ignore))) {
      const { from, to, who } = overlap;
      if (String(values[to]) < String(values[from])) out.push({ field: to, text: 'The end is before the start.' });
      else if (rows(kindId).some((row) => row.id !== id && (!who || row[who] === values[who]) && !(overlap.ignore && matches(row, overlap.ignore)) && String(values[from]) <= String(row[to]) && String(row[from]) <= String(values[to]))) out.push({ field: from, text: 'It is already taken for some of those days.' });
    }
    if (overlap?.day && overlap.time && values[overlap.day] && values[overlap.time] && !(overlap.ignore && matches(values, overlap.ignore))) {
      const { day, time } = overlap as { day: string; time: string };
      const minute = (time: unknown) => { const [hour, minutes] = String(time).split(':').map(Number); return hour! * 60 + (minutes || 0); };
      const length = (row: Record<string, unknown>) => {
        if (typeof overlap.minutes === 'number') return overlap.minutes;
        const [from, field] = String(overlap.minutes ?? '').split('.');
        const value = field ? find(kind.fields.find((one) => one.id === from)!.to, row[from!])?.[field] : row[from!];
        return Number(value) || 30;
      };
      const start = minute(values[time]);
      const clash = rows(kindId).find((row) => row.id !== id && row[day] === values[day] && (!overlap.who || row[overlap.who] === values[overlap.who])
        && !(overlap.ignore && matches(row, overlap.ignore)) && start < minute(row[time]) + length(row) && minute(row[time]) < start + length(values));
      if (clash) out.push({ field: time, text: 'That time is already taken.' });
    }
    // A record of who is away (who, from, to) closes those days for that person.
    const away = app.booking?.bookings === kindId ? app.booking.away : undefined, who = overlap?.who;
    if (away && overlap?.day && overlap.time && who && values[overlap.day] && values[who] && rows(away).some((row) => row.with === values[who] && String(values[overlap.day!]) >= String(row.from) && String(values[overlap.day!]) <= String(row.to))) {
      out.push({ field: overlap.time, text: 'That person is away that day.' });
    }
    return out;
  }

  const fill = (values: Record<string, unknown>, from: Row): Record<string, unknown> => Object.fromEntries(Object.entries(values).map(([key, value]) => {
    if (typeof value !== 'string') return [key, value];
    if (value === '{today}') return [key, now().slice(0, 10)];
    const whole = /^\{(\w+)\}$/.exec(value);
    return [key, whole ? copy(from[whole[1]!] ?? '') : value.replace(/\{(\w+)\}/g, (_, name: string) => String(from[name] ?? ''))];
  }));

  /** Rules fire once for the change a person made; what a rule changes fires no further rules, so there is no loop. */
  function run(on: 'add' | 'change', kind: string, record: Row, before?: Row) {
    for (const rule of app.rules ?? []) {
      if (rule.on !== on || rule.kind !== kind) continue;
      const read = full(kind, record) as Row;
      if (rule.when && !matches(read, rule.when, before)) continue;
      if (rule.set) Object.assign(record, fill(rule.set, record));
      if (rule.make) insert(rule.make.kind, fill(rule.make.values, record));
      if (rule.notify) state.notices.unshift({ at: now(), text: String(fill({ text: rule.notify }, read as Row).text) });
    }
    state.notices.length = Math.min(state.notices.length, 100);
  }

  function insert(kindId: string, values: Record<string, unknown>): Row {
    const kind = kindOf(kindId), at = now();
    const record: Row = { id: `${kindId}-${(++state.counter).toString(36)}-${Math.random().toString(36).slice(2, 7)}`, owner: who.id, created: at, updated: at, history: [{ at, who: who.name, what: 'created' }], notes: [] };
    for (const field of kind.fields) if (!field.formula) record[field.id] = clean(field, values[field.id] ?? (field.value === '{today}' ? at.slice(0, 10) : field.value ?? (field.type === 'person' ? who.id : kind.stage?.field === field.id ? kind.stage.steps[0] : '')));
    rows(kindId).push(record);
    return record;
  }

  function add(kindId: string, values: Record<string, unknown>): { record?: Row; problems: Problem[] } {
    if (!can('add', kindId)) return { problems: [{ field: '', text: 'You may not add this.' }] };
    const kind = kindOf(kindId);
    const draft = Object.fromEntries(kind.fields.filter((field) => !field.formula).map((field) => [field.id, clean(field, values[field.id] ?? field.value ?? (kind.stage?.field === field.id ? kind.stage.steps[0] : field.type === 'person' ? who.id : ''))]));
    for (const field of kind.fields) if (draft[field.id] === '{today}') draft[field.id] = now().slice(0, 10);
    const problems = check(kindId, draft);
    if (problems.length) return { problems };
    const record = insert(kindId, draft);
    run('add', kindId, record);
    changed();
    return { record, problems: [] };
  }

  function change(kindId: string, id: string, values: Record<string, unknown>, byAction = false): { record?: Row; problems: Problem[] } {
    const record = find(kindId, id), kind = kindOf(kindId);
    if (!record) return { problems: [{ field: '', text: 'It is no longer there.' }] };
    if (!can('edit', kindId, record)) return { problems: [{ field: '', text: 'You may not change this.' }] };
    const next: Record<string, unknown> = { ...record };
    for (const field of kind.fields) if (!field.formula && field.id in values && !field.hide.includes(who.role) && (byAction || !locked(field))) next[field.id] = clean(field, values[field.id]);
    const step = kind.stage?.field;
    // The moves limit what a person picks; an action is its own checked way, so it may go where no hand move does.
    if (step && next[step] !== record[step] && !byAction) {
      const refused = moveRefused(kind, String(record[step] ?? ''), String(next[step]));
      if (refused) return { problems: [{ field: step, text: refused }] };
    }
    const problems = check(kindId, next, id);
    if (problems.length) return { problems };
    const before = copy(record), differs = kind.fields.filter((field) => !field.formula && JSON.stringify(record[field.id]) !== JSON.stringify(next[field.id]));
    if (!differs.length) return { record, problems: [] };
    for (const field of differs) record[field.id] = next[field.id];
    record.updated = now();
    const was = Object.fromEntries(differs.filter((field) => field.versions && before[field.id]).map((field) => [field.id, String(before[field.id])]));
    record.history.push({ at: record.updated, who: who.name, ...(Object.keys(was).length ? { was } : {}), what: differs.map((field) => field.type === 'lines' || field.type === 'file' || field.type === 'sign' ? field.label : `${field.label}: ${show(field, before[field.id]) || '—'} → ${show(field, record[field.id]) || '—'}`).join('; ') });
    if (record.history.length > 60) record.history.splice(0, record.history.length - 60);
    run('change', kindId, record, before);
    tell(kindId, record, record.history.at(-1)!.what);
    changed();
    return { record, problems: [] };
  }

  const locked = (field: Field) => field.lock.includes(who.role) && app.roles[who.role]?.can !== '*';
  /** Those watching a record hear of what others do to it. */
  function tell(kindId: string, record: Row, what: string) {
    for (const person of record.watchers ?? []) if (person !== who.id) state.notices.unshift({ at: now(), to: person, text: `${title(kindId, record.id)} · ${who.name}: ${what.slice(0, 120)}` });
    state.notices.length = Math.min(state.notices.length, 100);
  }
  const notices = () => state.notices.filter((notice) => !notice.to || notice.to === who.id);

  function moveRefused(kind: Kind, from: string, to: string): string {
    const limit = kind.stage?.limits?.[to];
    if (limit && from !== to && rows(kind.id).filter((row) => row[kind.stage!.field] === to).length >= limit) return `${to} is full (${limit}). Finish something there first.`;
    const moves = kind.stage?.moves;
    if (!moves || !from) return '';
    const move = moves.find(([a, b]) => (a === from || a === '*') && b === to);
    if (!move) return `It cannot go from ${from} to ${to}.`;
    return move[2] && !move[2].includes(who.role) && app.roles[who.role]?.can !== '*' ? `Only ${move[2].join(' or ')} may move it to ${to}.` : '';
  }
  const nextSteps = (kindId: string, record: Row) => {
    const kind = kindOf(kindId);
    return !kind.stage || !can('edit', kindId, record) ? [] : kind.stage.steps.filter((step) => step !== record[kind.stage!.field] && !moveRefused(kind, String(record[kind.stage!.field] ?? ''), step));
  };

  const actionsFor = (kindId: string, record: Row) => kindOf(kindId).actions.filter((action) => (!action.roles || action.roles.includes(who.role) || app.roles[who.role]?.can === '*')
    && (!action.when || matches(full(kindId, record) as Row, action.when))
    && (action.make && !action.set && !action.adjust ? can('add', action.make.kind) : can('edit', kindId, record)));
  function act(kindId: string, id: string, label: string, asked: Record<string, unknown> = {}): { record?: Row; made?: Row; problems: Problem[] } {
    const record = find(kindId, id), action = record && actionsFor(kindId, record).find((one) => one.label === label);
    if (!record || !action) return { problems: [{ field: '', text: 'That cannot be done now.' }] };
    const read = { ...(full(kindId, record) as Row), ...asked };
    // Every count is worked out before anything changes, so a shortage changes nothing.
    const counts: Array<{ row: Row; field: string; value: number }> = [];
    if (action.adjust) {
      const { lines, link, quantity, field, by } = action.adjust, to = kindOf(kindId).fields.find((one) => one.id === lines)!.columns.find((one) => one.id === link)!.to;
      const wanted = new Map<string, number>();
      for (const line of (record[lines] ?? []) as Array<Record<string, unknown>>) wanted.set(String(line[link]), (wanted.get(String(line[link])) ?? 0) + (Number(line[quantity]) || 0));
      for (const [id, many] of wanted) {
        const row = find(to, id);
        if (!row) return { problems: [{ field: lines, text: 'Something on a line no longer exists.' }] };
        const value = round((Number(row[field]) || 0) + by * many);
        if (value < 0) return { problems: [{ field: lines, text: `There is not enough of ${title(to, id)}: ${Number(row[field]) || 0} there, ${many} asked.` }] };
        counts.push({ row, field, value });
      }
    }
    let made: Row | undefined;
    if (action.make) {
      const to = kindOf(action.make.kind), values = fill(action.make.values, read);
      for (const field of to.fields) if (values[field.id] === undefined && !field.formula) values[field.id] = field.value ?? (to.stage?.field === field.id ? to.stage.steps[0] : field.type === 'person' ? who.id : '');
      for (const field of to.fields) if (!field.formula) values[field.id] = clean(field, values[field.id] === '{today}' ? now().slice(0, 10) : values[field.id]);
      const problems = check(to.id, values);
      if (problems.length) return { problems };
      made = insert(to.id, values);
      run('add', to.id, made);
    }
    if (action.set || Object.keys(asked).length) {
      const result = change(kindId, id, { ...asked, ...fill(action.set ?? {}, read) }, true);
      if (result.problems.length) { if (made) rows(action.make!.kind).splice(rows(action.make!.kind).indexOf(made), 1); return result; }
    }
    for (const one of counts) { one.row.history.push({ at: now(), who: who.name, what: `${one.field}: ${Number(one.row[one.field]) || 0} → ${one.value}` }); one.row[one.field] = one.value; one.row.updated = now(); }
    record.history.push({ at: now(), who: who.name, what: action.label });
    changed();
    return { record, made, problems: [] };
  }

  function remove(kindId: string, id: string): { undo?: () => void; problems: Problem[] } {
    const record = find(kindId, id);
    if (!record || !can('delete', kindId, record)) return { problems: [{ field: '', text: 'You may not delete this.' }] };
    for (const kind of app.kinds) for (const field of kind.fields) {
      if (field.type === 'link' && field.to === kindId && field.required && rows(kind.id).some((row) => row[field.id] === id)) return { problems: [{ field: '', text: `${kind.name} still use it. Move or delete those first.` }] };
    }
    const at = rows(kindId).indexOf(record);
    rows(kindId).splice(at, 1);
    changed();
    return { problems: [], undo: () => { rows(kindId).splice(Math.min(at, rows(kindId).length), 0, record); changed(); } };
  }

  function note(kindId: string, id: string, text: string) {
    const record = find(kindId, id);
    if (!record || !can('see', kindId, record) || !text.trim()) return;
    record.notes.push({ at: now(), who: who.name, text: text.trim() });
    // "@name" tells that person.
    const lower = text.toLowerCase();
    for (const person of state.people) if (person.id !== who.id && lower.includes(`@${person.name.toLowerCase()}`)) state.notices.unshift({ at: now(), to: person.id, text: `${who.name} → @${person.name}, ${title(kindId, id)}: ${text.trim().slice(0, 120)}` });
    tell(kindId, record, text.trim());
    changed();
  }

  function list(kindId: string, query: { search?: string; where?: Record<string, string>; rule?: Conditions; sort?: string; down?: boolean } = {}): Array<Row> {
    const kind = kindOf(kindId), fields = fieldsFor(kindId), wanted = (query.search ?? '').trim().toLowerCase();
    let out = visible(kindId).map((row) => full(kindId, row) as Row);
    if (wanted) out = out.filter((row) => fields.some((field) => show(field, row[field.id]).toLowerCase().includes(wanted)));
    for (const [field, value] of Object.entries(query.where ?? {})) if (value) out = out.filter((row) => String(row[field]) === value);
    if (query.rule) out = out.filter((row) => matches(row, query.rule!));
    const by = query.sort ?? '', field = kind.fields.find((one) => one.id === by);
    if (field) {
      const key = (row: Row) => { const value = row[by]; return typeof value === 'number' ? value : show(field, value).toLowerCase(); };
      out.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), app.language, { numeric: true })) * (query.down ? -1 : 1); });
    } else out.reverse();
    return out;
  }

  function tile(one: Tile): { value: number; rows: Row[]; groups: Array<{ label: string; value: number }> } {
    const found = can('see', one.kind) ? list(one.kind, { rule: one.where }) : [];
    const amount = (row: Row) => (one.field ? Number(row[one.field]) || 0 : 1);
    const field = kindOf(one.kind).fields.find((each) => each.id === one.by);
    const groups = new Map<string, number>(field?.choices.map((choice) => [choice, 0]));
    if (field) for (const row of found) { const label = field.type === 'date' ? String(row[field.id]).slice(0, 7) : show(field, row[field.id]) || '—'; groups.set(label, round((groups.get(label) ?? 0) + amount(row))); }
    return { value: round(found.reduce((sum, row) => sum + amount(row), 0)), rows: found, groups: [...groups].map(([label, value]) => ({ label, value })) };
  }

  /** A cell that starts like a formula is written as text, so a spreadsheet does not run it. */
  const cell = (text: string) => { const safe = /^[=+@\t\r]|^-(?!\d)/.test(text) ? `'${text}` : text; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  function toCsv(kindId: string, found = list(kindId)): string {
    const fields = fieldsFor(kindId).filter((field) => field.type !== 'lines' && field.type !== 'file' && field.type !== 'sign');
    return [fields.map((field) => cell(field.label)), ...found.map((row) => fields.map((field) => cell(field.type === 'money' || field.type === 'number' ? String(row[field.id] ?? '') : show(field, row[field.id]))))].map((line) => line.join(',')).join('\r\n');
  }
  function fromCsv(kindId: string, text: string): { added: number; refused: Array<{ line: number; why: string }> } {
    const table: string[][] = [[]];
    let value = '', quoted = false;
    for (let at = 0; at < text.length; at += 1) {
      const character = text[at]!;
      if (quoted) { if (character === '"' && text[at + 1] === '"') { value += '"'; at += 1; } else if (character === '"') quoted = false; else value += character; }
      else if (character === '"' && !value) quoted = true;
      else if (character === ',') { table.at(-1)!.push(value); value = ''; }
      else if (character === '\n' || character === '\r') { if (character === '\r' && text[at + 1] === '\n') at += 1; table.at(-1)!.push(value); value = ''; table.push([]); }
      else value += character;
    }
    table.at(-1)!.push(value);
    const [head = [], ...lines] = table.filter((line) => line.some((one) => one.trim()));
    const fields = head.map((label) => fieldsFor(kindId).find((field) => !field.formula && [field.id, field.label].some((name) => name.toLowerCase() === label.replace(/^\uFEFF/, '').trim().toLowerCase())));
    const refused: Array<{ line: number; why: string }> = [];
    let added = 0;
    lines.forEach((line, at) => {
      const values: Record<string, unknown> = {};
      fields.forEach((field, column) => {
        if (!field) return;
        const given = (line[column] ?? '').trim();
        values[field.id] = field.type === 'link' ? rows(field.to).find((row) => title(field.to, row.id).toLowerCase() === given.toLowerCase())?.id ?? given : given;
      });
      const result = add(kindId, values);
      if (result.record) added += 1; else refused.push({ line: at + 2, why: result.problems.map((problem) => problem.text).join(' ') });
    });
    return { added, refused };
  }

  /** Sample records, with "#2" in a link meaning the second sample of that kind. Only into an empty app. */
  function sample() {
    if (Object.values(state.records).some((list) => list.length)) return;
    const made: Record<string, Row[]> = {};
    for (const [kindId, list] of Object.entries(app.seed ?? {})) for (const given of list) {
      const values = Object.fromEntries(Object.entries(given).map(([key, value]) => {
        const field = kindOf(kindId).fields.find((one) => one.id === key);
        const reference = (to: string, text: unknown) => (typeof text === 'string' && /^#\d+$/.test(text) ? made[to]?.[Number(text.slice(1)) - 1]?.id ?? '' : text);
        if (field?.type === 'link') return [key, reference(field.to, value)];
        if (field?.type === 'lines') return [key, (value as Array<Record<string, unknown>>).map((line) => Object.fromEntries(Object.entries(line).map(([name, text]) => { const column = field.columns.find((one) => one.id === name); return [name, column?.type === 'link' ? reference(column.to, text) : text]; })))];
        const day = typeof value === 'string' && /^\{today([+-]\d+)?\}$/.exec(value);
        return [key, day ? new Date(Date.parse(now()) + Number(day[1] ?? 0) * 86_400_000).toISOString().slice(0, 10) : value];
      }));
      (made[kindId] ??= []).push(insert(kindId, values));
    }
    changed();
  }

  const open = (kind: Kind, row: Row) => !kind.stage || !kind.done.includes(String(row[kind.stage.field] ?? ''));
  /** What is late or due within `days`, soonest first. */
  function due(days = 7): Array<{ kind: Kind; row: Row; date: string; late: boolean }> {
    const today = now().slice(0, 10), last = addDays(today, days);
    return app.kinds.filter((kind) => kind.due).flatMap((kind) => visible(kind.id).filter((row) => row[kind.due] && String(row[kind.due]) <= last && open(kind, row)).map((row) => ({ kind, row, date: String(row[kind.due]), late: String(row[kind.due]) < today }))).sort((a, b) => a.date.localeCompare(b.date));
  }
  /** Makes what has come round since the app was last open. The newest copy carries the repeating on, so none is made twice. */
  function repeats(): number {
    const today = now().slice(0, 10);
    let made = 0;
    for (const kind of app.kinds.filter((one) => one.repeat)) for (const first of [...rows(kind.id)]) {
      const { field, date } = kind.repeat!;
      let record = first;
      for (let guard = 0; guard < 60 && ['Weekly', 'Monthly', 'Yearly'].includes(String(record[field])) && record[date] && String(record[date]) <= today; guard += 1) {
        const at = String(record[date]), next = record[field] === 'Weekly' ? addDays(at, 7) : addMonths(at, record[field] === 'Monthly' ? 1 : 12);
        const values: Record<string, unknown> = { ...copy(record), [date]: next };
        const dated = kind.date && kind.date !== date ? kind.date : '';
        if (dated) values[dated] = at;
        for (const one of kind.fields) if (one.unique && values[one.id]) values[one.id] = `${String(values[one.id]).replace(/ \d{4}-\d\d-\d\d$/, '')} ${at}`;
        if (kind.stage) values[kind.stage.field] = kind.stage.steps[0];
        const copied = insert(kind.id, values);
        record[field] = ''; record = copied; made += 1;
      }
    }
    if (made) changed();
    return made;
  }
  function duplicates(kindId: string): Row[][] {
    const found = visible(kindId), fields = kindOf(kindId).fields, of = (type: string) => fields.find((field) => field.type === type)?.id;
    const match = { email: of('email'), phone: of('phone'), name: fields.find((field) => /^(name|title)$/.test(field.id))?.id };
    return found.length > 1 ? findDuplicates(found, match).map((group) => group.rows.map((at) => found[at]!)) : [];
  }
  /** Makes one record of several: the first keeps its id, gaps are filled from the others, and what pointed at them now points at it. */
  function merge(kindId: string, ids: string[]): { problems: Problem[] } {
    const list = ids.map((id) => find(kindId, id)).filter((row): row is Row => !!row);
    if (list.length < 2 || !list.every((row) => can('edit', kindId, row) && can('delete', kindId, row))) return { problems: [{ field: '', text: 'You may not merge these.' }] };
    const [kept, ...others] = list as [Row, ...Row[]];
    const plain = kindOf(kindId).fields.filter((field) => !field.formula).map((field) => field.id);
    const { record, others: left } = mergeRecords(list.map((row) => Object.fromEntries(['id', ...plain].map((key) => [key, row[key]]))));
    Object.assign(kept, record, { updated: now() });
    for (const row of others) { kept.notes.push(...row.notes); rows(kindId).splice(rows(kindId).indexOf(row), 1); }
    for (const [field, values] of Object.entries(left)) kept.notes.push({ at: now(), who: who.name, text: `Also had ${field}: ${values.join(', ')}` });
    const gone = new Set(others.map((row) => row.id));
    for (const kind of app.kinds) for (const row of rows(kind.id)) for (const field of kind.fields) {
      if (field.type === 'link' && field.to === kindId && gone.has(String(row[field.id]))) row[field.id] = kept.id;
      if (field.type === 'lines') for (const line of (row[field.id] ?? []) as Array<Record<string, unknown>>) for (const column of field.columns) if (column.type === 'link' && column.to === kindId && gone.has(String(line[column.id]))) line[column.id] = kept.id;
    }
    kept.history.push({ at: now(), who: who.name, what: `merged ${others.length + 1} records` });
    changed();
    return { problems: [] };
  }
  function search(text: string, most = 30): Array<{ kind: Kind; row: Row }> {
    return text.trim() ? app.kinds.filter((kind) => can('see', kind.id)).flatMap((kind) => list(kind.id, { search: text }).map((row) => ({ kind, row }))).slice(0, most) : [];
  }
  const activity = (most = 10) => app.kinds.flatMap((kind) => visible(kind.id).map((row) => ({ kind, row, entry: row.history.at(-1)! }))).filter((one) => one.entry).sort((a, b) => b.entry.at.localeCompare(a.entry.at)).slice(0, most);
  function addField(kindId: string, label: string, type: string, choices = ''): string {
    const id = label.trim().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
    if (app.roles[who.role]?.can !== '*') return 'Only an admin adds fields.';
    if (!id || RESERVED.has(id) || kindOf(kindId).fields.some((field) => field.id.toLowerCase() === id.toLowerCase())) return 'That name cannot be used.';
    const spec = type === 'choice' ? `choice:${choices.split(',').map((one) => one.trim()).filter(Boolean).join('|')}` : type;
    custom(kindId, id, spec);
    ((state.fields ??= {})[kindId] ??= []).push([id, spec]);
    changed();
    return '';
  }
  /** A vote or a watch, given or taken back. */
  function toggle(kindId: string, id: string, what: 'votes' | 'watchers') {
    const record = find(kindId, id);
    if (!record || !can('see', kindId, record)) return;
    const list = record[what] ?? [];
    record[what] = list.includes(who.id) ? list.filter((one) => one !== who.id) : [...list, who.id];
    changed();
  }
  const key = (kind: string, id: string) => `${kind}:${id}`;
  const found = (keys: string[]) => keys.map((one) => { const at = one.indexOf(':'), kind = app.kinds.find((each) => each.id === one.slice(0, at)), row = kind && find(kind.id, one.slice(at + 1)); return kind && row && can('see', kind.id, row) ? { kind, row: full(kind.id, row) as Row } : undefined; }).filter((one): one is { kind: Kind; row: Row } => !!one);
  function star(kind: string, id: string) {
    const list = ((state.stars ??= {})[who.id] ?? []);
    state.stars[who.id] = list.includes(key(kind, id)) ? list.filter((one) => one !== key(kind, id)) : [key(kind, id), ...list].slice(0, 50);
    changed();
  }
  const starred = (kind: string, id: string) => !!state.stars?.[who.id]?.includes(key(kind, id));
  const stars = () => found(state.stars?.[who.id] ?? []);
  function visit(kind: string, id: string) { const list = ((state.seen ??= {})[who.id] ?? []); if (list[0] === key(kind, id)) return; state.seen[who.id] = [key(kind, id), ...list.filter((one) => one !== key(kind, id))].slice(0, 12); changed(); }
  const recent = () => found(state.seen?.[who.id] ?? []);
  /** A copy of a record, with the records of the kinds named in `copy` that point at it. */
  function clone(kindId: string, id: string): { record?: Row; problems: Problem[] } {
    const first = find(kindId, id), kind = kindOf(kindId);
    if (!first || !can('add', kindId)) return { problems: [{ field: '', text: 'You may not add this.' }] };
    const copied = (of: Kind, row: Row, changes: Record<string, unknown>) => {
      const values: Record<string, unknown> = { ...copy(row), ...changes };
      for (const field of of.fields) if (field.unique && values[field.id]) { let text = `${String(values[field.id])} (copy)`; for (let at = 2; rows(of.id).some((other) => other[field.id] === text); at += 1) text = `${String(values[field.id])} (copy ${at})`; values[field.id] = text; }
      if (of.stage) values[of.stage.field] = of.stage.steps[0];
      return insert(of.id, values);
    };
    const record = copied(kind, first, {});
    if (!kind.fields.find((field) => field.id === kind.title)?.unique) record[kind.title] = `${String(first[kind.title] ?? '')} (copy)`;
    for (const name of kind.copy) {
      const other = kindOf(name), link = other.fields.find((field) => field.type === 'link' && field.to === kindId);
      if (link) for (const row of rows(name).filter((one) => one[link.id] === id)) copied(other, row, { [link.id]: record.id });
    }
    changed();
    return { record, problems: [] };
  }
  /** Brings back the text a field had before the change at `index` of the history. */
  const restore = (kindId: string, id: string, index: number, field: string) => { const was = find(kindId, id)?.history[index]?.was?.[field]; return was === undefined ? { problems: [{ field, text: 'That version is gone.' }] } : change(kindId, id, { [field]: was }); };
  /** Records under the record they belong to, when a kind links to itself; `depth` says how far in. */
  function tree(kindId: string, among = list(kindId)): Array<{ row: Row; depth: number }> {
    const link = kindOf(kindId).fields.find((field) => field.type === 'link' && field.to === kindId);
    const ids = new Set(among.map((row) => row.id)), placed = new Set<string>(), out: Array<{ row: Row; depth: number }> = [];
    const put = (row: Row, depth: number) => { if (placed.has(row.id)) return; placed.add(row.id); out.push({ row, depth }); for (const child of among) if (link && child[link.id] === row.id) put(child, depth + 1); };
    for (const row of among) if (!link || !ids.has(String(row[link.id]))) put(row, 0);
    for (const row of among) put(row, 0);
    return out;
  }
  /** Moves a record's date, and its end with it, by whole days; `ends` moves only the end. */
  function shift(kindId: string, id: string, days: number, ends = false) {
    const record = find(kindId, id), kind = kindOf(kindId);
    if (!record || !days || !record[kind.date]) return { problems: [] as Problem[] };
    const values: Record<string, unknown> = {};
    if (!ends) values[kind.date] = addDays(String(record[kind.date]).slice(0, 10), days);
    if (kind.end && record[kind.end]) values[kind.end] = addDays(String(record[kind.end]).slice(0, 10), days);
    return change(kindId, id, values);
  }
  const fillIn = (kindId: string, id: string, text: string) => {
    const record = find(kindId, id);
    if (!record || !can('see', kindId, record)) return '';
    const read = full(kindId, record);
    return text.replace(/\{(\w+)\}/g, (all, name: string) => { if (name === 'today') return now().slice(0, 10); if (name === 'app') return app.name; const field = fieldsFor(kindId).find((one) => one.id === name); return field ? show(field, read[name]) : all; });
  };

  const keepView = (kindId: string, view: SavedView | undefined, remove = '') => { const list = ((state.views ??= {})[kindId] ??= []).filter((one) => one.name !== (view?.name ?? remove)); state.views[kindId] = view ? [...list, view] : list; changed(); };

  return { app, state, can, locked, notices, toggle, star, starred, stars, visit, recent, clone, restore, tree, shift, fillIn, due, repeats, duplicates, merge, search, activity, addField, keepView, list, full: (kind: string, id: string) => { const record = find(kind, id); return record && can('see', kind, record) ? full(kind, record) as Row : undefined; },
    kindOf, fieldsFor, title, show, check, add, change: (kind: string, id: string, values: Record<string, unknown>) => change(kind, id, values), act, remove, note, nextSteps, actionsFor, tile, toCsv, fromCsv, sample,
    get who() { return who; }, signAs(person: Person) { who = person; } };
}
export type AppData = ReturnType<typeof createAppData>;

/**
 * The database for an app several people share, on Supabase: one table of records, the roles of the members, and what
 * each role may do, held by row level security so the rules stand even when somebody calls the database directly.
 */
export function appSql(spec: AppSpec): string {
  const app = readApp(spec), slug = app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
  const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
  const rights: string[] = [];
  for (const [role, one] of Object.entries(app.roles)) for (const kind of app.kinds) {
    const words = one.can === '*' ? ['all'] : (one.can?.[kind.id] ?? '').split(/[\s,]+/).filter(Boolean);
    const verbs = ['see', 'add', 'edit', 'delete'].filter((verb) => words.includes(verb) || words.includes('all'));
    for (const verb of verbs) rights.push(`(${quote(slug)}, ${quote(one.public ? 'visitor' : role)}, ${quote(kind.id)}, ${quote(verb)}, ${words.includes('own')})`);
  }
  const slots = app.kinds.filter((kind) => kind.noOverlap?.day && kind.noOverlap.time).map((kind) => {
    const rule = kind.noOverlap!, parts = [rule.day!, rule.time!, ...(rule.who ? [rule.who] : [])].map((field) => `(data->>${quote(field)})`);
    const unless = rule.ignore && 'field' in rule.ignore && rule.ignore.test === 'is' ? ` and coalesce(data->>${quote(rule.ignore.field)}, '') <> ${quote(String(rule.ignore.value))}` : '';
    return `-- The same start time cannot be taken twice, even by two people at the same moment.\ncreate unique index if not exists ${`app_slot_${slug}_${kind.id}`.replace(/[^a-z0-9_]/g, '_')} on public.app_records (app, ${parts.join(', ')}) where app = ${quote(slug)} and kind = ${quote(kind.id)}${unless};`;
  }).join('\n');
  const allows = (verb: string) => `public.app_allows(app, kind, ${quote(verb)}, owner)`;
  return `-- ${app.name}: run this once in the Supabase SQL editor.
create table if not exists public.app_records (app text not null, kind text not null, id text not null, owner uuid default auth.uid(), data jsonb not null default '{}'::jsonb, updated timestamptz not null default now(), primary key (app, id));
create table if not exists public.app_members (app text not null, user_id uuid not null references auth.users on delete cascade, role text not null, name text not null default '', primary key (app, user_id));
create table if not exists public.app_rights (app text not null, role text not null, kind text not null, verb text not null, own_only boolean not null default false, primary key (app, role, kind, verb));
alter table public.app_records enable row level security;
alter table public.app_members enable row level security;
alter table public.app_rights enable row level security;
delete from public.app_rights where app = ${quote(slug)};
${rights.length ? `insert into public.app_rights (app, role, kind, verb, own_only) values\n  ${rights.join(',\n  ')};` : ''}
-- A signed-in person without a membership is a visitor, so a new account sees nothing private.
create or replace function public.app_allows(for_app text, for_kind text, for_verb text, for_owner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_rights r where r.app = for_app and r.kind = for_kind and r.verb = for_verb
    and (r.role = 'visitor' or r.role = (select m.role from public.app_members m where m.app = for_app and m.user_id = (select auth.uid())))
    and (not r.own_only or for_owner = (select auth.uid())))
$$;
create or replace function public.app_is_admin(for_app text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_members m where m.app = for_app and m.user_id = (select auth.uid()) and m.role = ${quote(Object.keys(app.roles)[0]!)})
$$;
drop policy if exists app_see on public.app_records; create policy app_see on public.app_records for select to anon, authenticated using (${allows('see')});
drop policy if exists app_add on public.app_records; create policy app_add on public.app_records for insert to anon, authenticated with check (owner is not distinct from (select auth.uid()) and ${allows('add')});
drop policy if exists app_edit on public.app_records; create policy app_edit on public.app_records for update to authenticated using (${allows('edit')}) with check (${allows('edit')});
drop policy if exists app_delete on public.app_records; create policy app_delete on public.app_records for delete to authenticated using (${allows('delete')});
drop policy if exists members_see on public.app_members; create policy members_see on public.app_members for select to authenticated using (user_id = (select auth.uid()) or public.app_is_admin(app));
drop policy if exists members_ask on public.app_members; create policy members_ask on public.app_members for insert to authenticated with check (user_id = (select auth.uid()) and role = 'pending');
drop policy if exists members_admin on public.app_members; create policy members_admin on public.app_members for all to authenticated using (public.app_is_admin(app)) with check (public.app_is_admin(app));
grant select, insert on public.app_records to anon;
grant select, insert, update, delete on public.app_records, public.app_members to authenticated;
${slots}
-- After signing up yourself, make yourself the first ${Object.keys(app.roles)[0]} (put your own email in):
-- insert into public.app_members (app, user_id, role) select ${quote(slug)}, id, ${quote(Object.keys(app.roles)[0]!)} from auth.users where email = 'you@example.com';
`;
}
