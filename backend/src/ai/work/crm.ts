/**
 * Customers, deals and conversations: the same person found twice, leads turned into customers once, honest forecasts,
 * fair assignment, answer times that count only open hours, rules, and who may see or change what. Studied in Batch 7
 * (Twenty, Frappe CRM, EspoCRM, Chatwoot); the code is Xroga's own.
 */
import { addDays, clockMinutes, inZone, moment, weekday, weekdayNumber, zonedMoment } from './dates.js';

export type Row = Readonly<Record<string, unknown>>;
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());
const folded = (value: unknown) => text(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.de', 'web.de', 'mail.ru', 'yandex.ru', 'qq.com', '163.com']);
/** An address as its mailbox sees it: no capitals, and for Gmail no dots or +words. */
export function sameEmail(value: unknown): string {
  const found = /^([^\s@]+)@([^\s@]+\.[^\s@]+)$/.exec(text(value).toLowerCase());
  if (!found) return '';
  const google = found[2] === 'gmail.com' || found[2] === 'googlemail.com', name = found[1]!.replace(/\+.*$/, '');
  return google ? `${name.replace(/\./g, '')}@gmail.com` : `${name}@${found[2]}`;
}
/** A phone number in one form. Give the country's calling code so 0300… and +92 300… are the same. */
export function samePhone(value: unknown, callingCode = ''): string {
  const latin = text(value).replace(/[٠-٩۰-۹०-९]/g, (digit) => String((digit.charCodeAt(0) - (digit < '۰' ? 0x660 : digit < '०' ? 0x6f0 : 0x966)) % 10));
  let digits = latin.replace(/(?:ext|x)\.?\s*\d+$/i, '').replace(/[^\d+]/g, '');
  if (digits.replace(/\D/g, '').length < 7) return '';
  if (digits.startsWith('+')) digits = digits.slice(1); else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (callingCode) digits = callingCode.replace(/\D/g, '') + digits.replace(/^0/, '');
  return digits.replace(/\D/g, '');
}
const COMPANY = /\b(?:inc|llc|ltd|limited|gmbh|ag|sa|sarl|srl|bv|co|corp|corporation|company|pvt|private|plc|oy|ab|as|kg)\b/g;
const sameName = (value: unknown) => { const name = folded(value), bare = name.replace(COMPANY, ' ').replace(/\s+/g, ' ').trim() || name; return bare.split(' ').sort().join(' '); };
const sameSite = (value: unknown) => { const host = text(value).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0]!; return /\.[a-z\p{L}]{2,}$/u.test(host) && !FREE_MAIL.has(host) ? host : ''; };
/** How alike two names are, from 0 to 1, by the letter pairs they share. */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  // Two pair counts this far apart cannot reach 0.82, and “Shop 12” is not “Shop 13”.
  if (Math.min(a.length, b.length) < Math.max(a.length, b.length) * 0.6 || a.replace(/\D/g, '') !== b.replace(/\D/g, '')) return 0;
  const pairs = (value: string) => { const letters = [...value.replace(/ /g, '')]; return letters.slice(0, -1).map((letter, index) => letter + letters[index + 1]); };
  const one = pairs(a), two = pairs(b), left = new Map<string, number>();
  if (!one.length || !two.length) return 0;
  for (const pair of two) left.set(pair, (left.get(pair) ?? 0) + 1);
  const shared = one.filter((pair) => { const count = left.get(pair) ?? 0; if (count) left.set(pair, count - 1); return count; }).length;
  return (2 * shared) / (one.length + two.length);
}

export interface MatchFields { email?: string; phone?: string; name?: string; company?: string; website?: string; callingCode?: string }
export interface DuplicateGroup { rows: number[]; sure: boolean; why: string[] }
/**
 * Records that are the same person or company. The same mailbox or phone number is sure; a like name needs a second fact,
 * such as the company, to be offered at all, and is then only likely: a person decides. Rows are places in the list.
 */
export function findDuplicates(records: readonly Row[], fields: MatchFields): DuplicateGroup[] {
  if (records.length > 100_000) throw new Error('At most 100,000 records can be compared at once.');
  const up = records.map((_, index) => index), top = (at: number): number => { while (up[at] !== at) { up[at] = up[up[at]!]!; at = up[at]!; } return at; };
  const reasons = new Map<number, Set<string>>(), sure = new Set<number>(), likely: Array<[number, number, string]> = [];
  const join = (a: number, b: number, why: string) => {
    const one = top(a), two = top(b), head = Math.min(one, two), other = Math.max(one, two);
    reasons.set(head, new Set([...(reasons.get(head) ?? []), ...(reasons.get(other) ?? []), why])); up[other] = head;
  };
  const facts = records.map((record) => ({ email: fields.email ? sameEmail(record[fields.email]) : '', phone: fields.phone ? samePhone(record[fields.phone], fields.callingCode) : '', name: fields.name ? sameName(record[fields.name]) : '', company: fields.company ? sameName(record[fields.company]) : '', site: fields.website ? sameSite(record[fields.website]) : '' }));
  const first = new Map<string, number>();
  facts.forEach((fact, index) => {
    for (const [kind, value] of [['the same email', fact.email], ['the same phone number', fact.phone]] as const) if (value) { const met = first.get(`${kind}${value}`); if (met === undefined) first.set(`${kind}${value}`, index); else { join(met, index, kind); sure.add(top(index)); } }
  });
  // Names are compared only inside small groups that already share a fact, so a long list stays quick.
  const groups = new Map<string, number[]>();
  facts.forEach((fact, index) => {
    const mail = fact.email.split('@')[1] ?? '', keys = [fact.company && `c${fact.company}`, fact.site && `s${fact.site}`, mail && !FREE_MAIL.has(mail) && `s${mail}`, !fields.company && fact.name && `n${fact.name}`];
    for (const key of new Set(keys)) if (key) { const met = groups.get(key); if (met) met.push(index); else groups.set(key, [index]); }
  });
  for (const [key, list] of groups) {
    // In a very large group like names stand near each other once sorted, so each is compared with its neighbours.
    const large = list.length > 400, some = large ? [...list].sort((a, b) => (facts[a]!.name < facts[b]!.name ? -1 : facts[a]!.name > facts[b]!.name ? 1 : a - b)) : list;
    some.forEach((a, place) => { for (const b of some.slice(place + 1, large ? place + 31 : undefined)) if (facts[a]!.name && top(a) !== top(b)) {
      const clash = (facts[a]!.email && facts[b]!.email && facts[a]!.email !== facts[b]!.email ? 1 : 0) + (facts[a]!.phone && facts[b]!.phone && facts[a]!.phone !== facts[b]!.phone ? 1 : 0);
      const same = alike(facts[a]!.name, facts[b]!.name);
      if (clash < 2 && same >= (key[0] === 'n' ? 1 : 0.82) && !(key[0] === 'n' && clash)) likely.push([Math.min(a, b), Math.max(a, b), key[0] === 'n' ? 'the same name' : `${same === 1 ? 'the same' : 'a like'} name at the same company`]);
    } });
  }
  const sureTops = new Set([...sure].map(top));
  for (const [a, b, why] of likely) { sureTops.delete(top(a)); sureTops.delete(top(b)); join(a, b, why); }
  const out = new Map<number, number[]>();
  records.forEach((_, index) => { const head = top(index); if (reasons.has(head)) { const met = out.get(head); if (met) met.push(index); else out.set(head, [index]); } });
  return [...out].filter(([, rows]) => rows.length > 1).map(([head, rows]) => ({ rows, sure: sureTops.has(head), why: [...reasons.get(head)!] }));
}
/** One record from several: each field from the first that has it, newest first when `newest` names a date field. Other values are kept beside it, and nothing is lost. */
export function mergeRecords(records: readonly Row[], options: { id?: string; newest?: string } = {}): { record: Record<string, unknown>; others: Record<string, unknown[]>; mergedFrom: unknown[] } {
  const id = options.id ?? 'id', order = options.newest ? [...records].sort((a, b) => text(b[options.newest!]).localeCompare(text(a[options.newest!]))) : [...records], record: Record<string, unknown> = {}, others: Record<string, unknown[]> = {};
  for (const one of order) for (const [field, value] of Object.entries(one)) {
    if (field === id || text(value) === '') continue;
    if (record[field] === undefined) record[field] = value;
    else if (folded(record[field]) !== folded(value) && !(others[field] ?? []).some((other) => folded(other) === folded(value))) (others[field] ??= []).push(value);
  }
  // The oldest id stays, so links to it keep working.
  if (records[0]?.[id] !== undefined) record[id] = records[0][id];
  return { record, others, mergedFrom: records.map((one) => one[id]).filter((one) => one !== undefined) };
}
/** Turns a lead into a contact, a company and a deal, using the ones that exist. A lead turned before gives the same answer again. */
export function convertLead(lead: Row & { id: string }, known: { contacts: readonly Row[]; companies: readonly Row[] }, deal?: { name: string; amount?: number; currency?: string }) {
  if (lead.converted) return { already: true as const, ...(lead.converted as object) };
  const email = sameEmail(lead.email), phone = samePhone(lead.phone), site = sameSite(lead.website) || sameSite(email.split('@')[1] ?? ''), name = sameName(lead.company);
  const contact = known.contacts.find((one) => (email && sameEmail(one.email) === email) || (phone && samePhone(one.phone) === phone)), company = known.companies.find((one) => (site && sameSite(one.website) === site) || (name && sameName(one.name) === name));
  const companyId = company?.id ?? (text(lead.company) ? `company-${lead.id}` : undefined), contactId = contact?.id ?? `contact-${lead.id}`;
  return {
    already: false as const, contactId, ...(companyId ? { companyId } : {}), ...(deal ? { dealId: `deal-${lead.id}` } : {}),
    add: [...(!company && companyId ? [{ kind: 'company', id: companyId, name: lead.company, ...(site ? { website: site } : {}) }] : []), ...(!contact ? [{ kind: 'contact', id: contactId, name: lead.name, email: lead.email, phone: lead.phone, companyId }] : []), ...(deal ? [{ kind: 'deal', id: `deal-${lead.id}`, ...deal, contactId, companyId, source: lead.source }] : [])],
  };
}
/** Points for a lead with the reason for each, so a number is never a mystery. */
export function scoreLead(lead: Row, rules: ReadonlyArray<{ points: number; why: string; when: Conditions }>) {
  const reasons = rules.filter((rule) => matches(lead, rule.when)).map(({ points, why }) => ({ points, why }));
  return { score: reasons.reduce((sum, one) => sum + one.points, 0), reasons };
}

export interface Deal { id: string; amount: number; currency?: string; stage: string; closes?: string; closed?: string; created?: string; moved?: string; owner?: string }
export interface Stage { id: string; chance: number; kind?: 'open' | 'won' | 'lost'; days?: number }
/** The pipeline by month, currency and owner. Currencies are never added together, and deals whose date has passed are listed and not counted as coming. */
export function forecast(deals: readonly Deal[], stages: readonly Stage[], today: string) {
  const stage = new Map(stages.map((one) => [one.id, one])), months = new Map<string, { month: string; currency: string; open: number; weighted: number; won: number; deals: number }>(), overdue: string[] = [], stuck: Array<{ id: string; days: number }> = [], noDate: string[] = [];
  let won = 0, lost = 0;
  const wonAfter: number[] = [], byStage = new Map(stages.map((one) => [one.id, { stage: one.id, deals: 0, amounts: {} as Record<string, number> }]));
  const span = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
  for (const deal of deals) {
    const at = stage.get(deal.stage);
    if (!at) throw new Error(`Deal ${deal.id} is in the stage “${deal.stage}”, which is not in the list.`);
    const currency = deal.currency ?? '', kind = at.kind ?? 'open', row = byStage.get(at.id)!;
    row.deals += 1; row.amounts[currency] = (row.amounts[currency] ?? 0) + deal.amount;
    if (kind === 'won') { won += 1; if (deal.created && deal.closed) wonAfter.push(span(deal.created, deal.closed)); }
    if (kind === 'lost') { lost += 1; continue; }
    const date = kind === 'won' ? deal.closed ?? deal.closes : deal.closes;
    if (kind === 'open' && deal.moved && at.days !== undefined && span(deal.moved, today) > at.days) stuck.push({ id: deal.id, days: span(deal.moved, today) });
    if (!date) { noDate.push(deal.id); continue; }
    if (kind === 'open' && date < today) { overdue.push(deal.id); continue; }
    const month = date.slice(0, 7), key = `${month}|${currency}`, held = months.get(key) ?? { month, currency, open: 0, weighted: 0, won: 0, deals: 0 };
    held.deals += 1;
    if (kind === 'won') held.won += deal.amount; else { held.open += deal.amount; held.weighted += deal.amount * at.chance / 100; }
    months.set(key, held);
  }
  const neat = (value: number) => Number(value.toFixed(2)), sorted = wonAfter.sort((a, b) => a - b);
  return { months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency)).map((one) => ({ ...one, open: neat(one.open), weighted: neat(one.weighted), won: neat(one.won) })), stages: [...byStage.values()], winRate: won + lost ? Number((won / (won + lost)).toFixed(4)) : null, daysToWin: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)]! : null, overdue, stuck, noDate };
}

export interface OpenHours { hours: Readonly<Record<string, readonly [string, string]>>; holidays?: readonly string[]; zone?: string }
function openSpan(day: string, open: OpenHours, hours: ReadonlyMap<number, readonly [string, string]>): [number, number] | undefined {
  const span = hours.get(weekday(day));
  return !span || open.holidays?.includes(day) ? undefined : [zonedMoment(day, clockMinutes(span[0]), open.zone ?? 'UTC'), zonedMoment(day, clockMinutes(span[1]), open.zone ?? 'UTC')];
}
const hoursOf = (open: OpenHours) => new Map(Object.entries(open.hours).map(([day, span]) => [weekdayNumber(day), span]));
/** The moment by which an answer is due, counting only minutes in which the desk is open. */
export function dueBy(from: string | number, minutes: number, open: OpenHours): string {
  const zone = open.zone ?? 'UTC', hours = hoursOf(open);
  let left = minutes * 60_000, at = moment(from, zone);
  for (let day = inZone(at, zone).day, tries = 0; tries < 1_500; day = addDays(day, 1), tries += 1) {
    const span = openSpan(day, open, hours);
    if (!span || span[1] <= at) continue;
    const start = Math.max(at, span[0]);
    if (span[1] - start >= left) return new Date(start + left).toISOString();
    left -= span[1] - start; at = span[1];
  }
  throw new Error('The desk is never open long enough: check its hours.');
}
/** Minutes between two moments in which the desk was open. */
export function openMinutes(from: string | number, to: string | number, open: OpenHours): number {
  const zone = open.zone ?? 'UTC', hours = hoursOf(open), a = moment(from, zone), b = moment(to, zone);
  let total = 0;
  if (b > a) for (let day = inZone(a, zone).day, last = inZone(b, zone).day; day <= last; day = addDays(day, 1)) { const span = openSpan(day, open, hours); if (span) total += Math.max(0, Math.min(b, span[1]) - Math.max(a, span[0])); }
  return total / 60_000;
}
export interface Message { at: string; by: 'customer' | 'agent' | 'bot' | 'note' }
/**
 * Whether a conversation was answered in time. The first answer and every later one are counted; time waiting for the
 * customer is not, and neither a bot nor a private note is an answer.
 */
export function answerTimes(messages: readonly Message[], promise: { first: number; next?: number; solve?: number }, open: OpenHours, now: string, solvedAt?: string) {
  const list = [...messages].sort((a, b) => moment(a.at) - moment(b.at)), answers: Array<{ asked: string; answered?: string; minutes: number; due: string; late: boolean }> = [];
  let waiting: string | undefined, ours = 0;
  for (const one of list) {
    if (one.by === 'customer') waiting ??= one.at;
    else if (one.by === 'agent' && waiting) { const minutes = openMinutes(waiting, one.at, open), allowed = answers.length ? promise.next ?? promise.first : promise.first; answers.push({ asked: waiting, answered: one.at, minutes, due: dueBy(waiting, allowed, open), late: minutes > allowed }); ours += minutes; waiting = undefined; }
  }
  if (waiting && !solvedAt) { const minutes = openMinutes(waiting, now, open), allowed = answers.length ? promise.next ?? promise.first : promise.first; answers.push({ asked: waiting, minutes, due: dueBy(waiting, allowed, open), late: minutes > allowed }); ours += minutes; }
  const last = answers.at(-1);
  return { answers, waiting: Boolean(last && !last.answered), due: last && !last.answered ? last.due : null, late: answers.some((one) => one.late), workedMinutes: ours, solveLate: promise.solve !== undefined ? ours > promise.solve : null };
}
export interface Agent { id: string; online?: boolean; most?: number; skills?: readonly string[]; team?: string }
/** Gives waiting conversations to agents who are here, able and have room: the one with the least to do, then the one who waited longest for a turn. What nobody can take stays in the queue. */
export function shareWork<T extends { id: string; agent?: string; team?: string; needs?: readonly string[]; urgent?: number; since: string }>(waiting: readonly T[], agents: readonly Agent[], open: ReadonlyArray<{ agent?: string }>, lastTurn: Readonly<Record<string, string>> = {}) {
  const load = new Map(agents.map((agent) => [agent.id, open.filter((one) => one.agent === agent.id).length])), turn = new Map(agents.map((agent) => [agent.id, lastTurn[agent.id] ?? '']));
  const given: Array<{ id: string; agent: string }> = [], left: string[] = [];
  [...waiting].filter((one) => !one.agent).sort((a, b) => (b.urgent ?? 0) - (a.urgent ?? 0) || a.since.localeCompare(b.since)).forEach((one, index) => {
    const free = agents.filter((agent) => agent.online !== false && load.get(agent.id)! < (agent.most ?? Infinity) && (!one.team || agent.team === one.team) && (one.needs ?? []).every((need) => agent.skills?.includes(need)))
      .sort((a, b) => load.get(a.id)! - load.get(b.id)! || turn.get(a.id)!.localeCompare(turn.get(b.id)!))[0];
    if (!free) { left.push(one.id); return; }
    load.set(free.id, load.get(free.id)! + 1); turn.set(free.id, `~${String(index).padStart(9, '0')}`); given.push({ id: one.id, agent: free.id });
  });
  return { given, left };
}

type Test = 'is' | 'not' | 'has' | 'without' | 'above' | 'below' | 'empty' | 'filled' | 'one of' | 'begins' | 'ends' | 'at least' | 'at most' | 'changed to';
export type Conditions = { all: readonly Conditions[] } | { any: readonly Conditions[] } | { not: Conditions } | { field: string; test: Test; value?: unknown };
/** Whether a record fits a rule. Text ignores capitals and accents; an unknown test is an error and never quietly true. */
export function matches(record: Row, rule: Conditions, before?: Row): boolean {
  if ('all' in rule) return rule.all.every((one) => matches(record, one, before));
  if ('any' in rule) return rule.any.some((one) => matches(record, one, before));
  if ('not' in rule) return !matches(record, rule.not, before);
  const read = (from: Row) => rule.field.split('.').reduce<unknown>((at, name) => (at && typeof at === 'object' ? (at as Row)[name] : undefined), from);
  const value = read(record), list = Array.isArray(value) ? value.map(folded) : [folded(value)], wanted = folded(rule.value);
  const compare = () => { const a = Number(value), b = Number(rule.value); return text(value) === '' ? NaN : !Number.isNaN(a) && !Number.isNaN(b) ? a - b : text(value).localeCompare(text(rule.value)); };
  switch (rule.test) {
    case 'is': return list.includes(wanted);
    case 'not': return !list.includes(wanted);
    case 'has': return Array.isArray(value) ? list.includes(wanted) : list[0]!.includes(wanted);
    case 'without': return Array.isArray(value) ? !list.includes(wanted) : !list[0]!.includes(wanted);
    case 'begins': return list[0]!.startsWith(wanted);
    case 'ends': return list[0]!.endsWith(wanted);
    case 'above': return compare() > 0;
    case 'at least': return compare() >= 0;
    case 'at most': return compare() <= 0;
    case 'below': return compare() < 0;
    case 'empty': return list.every((one) => !one);
    case 'filled': return list.some(Boolean);
    case 'one of': return (Array.isArray(rule.value) ? rule.value : [rule.value]).map(folded).some((one) => list.includes(one));
    case 'changed to': return before !== undefined && folded(read(before)) !== list[0] && list[0] === wanted;
    default: throw new Error(`“${String((rule as { test: unknown }).test)}” is not a test.`);
  }
}
/** Which rules fire when a record is added or changed, with an id for each so running twice does nothing twice. A change made by a rule fires no rules, which is what stops a loop. */
export function firedRules(rules: ReadonlyArray<{ id: string; on: 'added' | 'changed'; when?: Conditions; do: unknown; stop?: boolean }>, record: Row & { id: string }, before: Row | undefined, change: { id: string; byRule?: boolean }) {
  const out: Array<{ rule: string; key: string; do: unknown }> = [];
  if (change.byRule) return out;
  for (const rule of rules) if ((rule.on === 'added') === (before === undefined) && (!rule.when || matches(record, rule.when, before))) { out.push({ rule: rule.id, key: `${rule.id}:${record.id}:${change.id}`, do: rule.do }); if (rule.stop) break; }
  return out;
}

export type Reach = 'all' | 'team' | 'own' | 'no';
export interface Role { [record: string]: { read?: Reach; add?: boolean; change?: Reach; delete?: Reach; hide?: readonly string[]; locked?: readonly string[] } }
export interface User { id: string; teams?: readonly string[]; roles: readonly string[] }
/** createAccess(roles): who may read, add, change or delete a record, and which fields they never get. What no role allows is refused. Ask it on the server. */
export function createAccess(roles: Readonly<Record<string, Role>>) {
  const order: Reach[] = ['no', 'own', 'team', 'all'];
  const rules = (user: User, kind: string) => user.roles.map((role) => roles[role]?.[kind]).filter((rule): rule is Role[string] => rule !== undefined);
  const reach = (user: User, kind: string, action: 'read' | 'change' | 'delete'): Reach => rules(user, kind).reduce<Reach>((most, rule) => (order.indexOf(rule[action] ?? 'no') > order.indexOf(most) ? rule[action]! : most), 'no');
  const may = (user: User, action: 'read' | 'add' | 'change' | 'delete', kind: string, record: Row = {}): boolean => {
    if (action === 'add') return rules(user, kind).some((rule) => rule.add === true);
    const far = reach(user, kind, action), teams = [record.team, ...(Array.isArray(record.teams) ? record.teams : [])].map(text).filter(Boolean);
    return far === 'all' || (far !== 'no' && text(record.owner) === user.id) || (far === 'team' && teams.some((team) => user.teams?.includes(team)));
  };
  // A field is hidden only when every role that reaches the record hides it.
  const without = (user: User, kind: string, which: 'hide' | 'locked') => { const lists = rules(user, kind).filter((rule) => (which === 'hide' ? rule.read : rule.change) !== undefined && (which === 'hide' ? rule.read : rule.change) !== 'no').map((rule) => rule[which] ?? []); return new Set(lists.length ? lists.reduce((a, b) => a.filter((field) => b.includes(field))) : []); };
  return {
    may, reach,
    /** The record as this person may see it, or undefined. */
    show(user: User, kind: string, record: Row): Record<string, unknown> | undefined { if (!may(user, 'read', kind, record)) return undefined; const hidden = without(user, kind, 'hide'); return Object.fromEntries(Object.entries(record).filter(([field]) => !hidden.has(field))); },
    /** What of a change may be saved, and what was refused. Handing a record to another owner needs the right to change all. */
    accept(user: User, kind: string, record: Row, change: Row): { ok: boolean; change: Record<string, unknown>; refused: string[] } {
      if (!may(user, 'change', kind, record)) return { ok: false, change: {}, refused: Object.keys(change) };
      const no = new Set([...without(user, kind, 'locked'), ...without(user, kind, 'hide'), 'id', ...(reach(user, kind, 'change') === 'all' ? [] : ['owner', 'team', 'teams'])]), refused = Object.keys(change).filter((field) => no.has(field));
      return { ok: true, refused, change: Object.fromEntries(Object.entries(change).filter(([field]) => !no.has(field))) };
    },
  };
}
