/**
 * Events and evenings out: a programme in several rooms without clashes, guests at tables, and a bill shared fairly.
 * Studied in Batch 7 (Odoo events, ERPNext, Cal); the code is Xroga's own.
 */
import { clockMinutes, dayNumber } from './dates.js';
import { fromMinor, shareOut, toMinor } from './money.js';

export interface Talk { id: string; title?: string; minutes: number; speakers?: readonly string[]; guests?: number; needs?: readonly string[]; topic?: string; /** Must come after these. */ after?: readonly string[]; /** Already settled. */ at?: { day: string; start: string; room: string }; days?: readonly string[] }
export interface Room { id: string; seats?: number; has?: readonly string[] }
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
/** Puts talks into rooms and times: no room or speaker twice at once, the audience seated, talks on one topic not against each other where it can be avoided. What does not fit is named with the reason. */
export function makeAgenda(talks: readonly Talk[], rooms: readonly Room[], days: ReadonlyArray<{ day: string; start: string; end: string; breaks?: ReadonlyArray<readonly [string, string]> }>, options: { pause?: number; every?: number; away?: Readonly<Record<string, ReadonlyArray<{ day: string; from?: string; to?: string }>>> } = {}) {
  const pause = options.pause ?? 10, every = options.every ?? 15, byId = new Map(talks.map((talk) => [talk.id, talk])), placed = new Map<string, { day: string; from: number; to: number; room: string }>(), left: Array<{ id: string; why: string }> = [];
  if (byId.size !== talks.length) throw new Error('Two talks have the same id.'); if (!rooms.length || !days.length) throw new Error('Give at least one room and one day.');
  const sorted = [...days].sort((a, b) => dayNumber(a.day) - dayNumber(b.day)), depth = new Map<string, number>();
  const chain = (id: string, path: readonly string[] = []): number => { if (path.includes(id)) throw new Error(`${[...path, id].join(' → ')}: these talks wait for each other.`); const known = depth.get(id); if (known !== undefined) return known; const talk = byId.get(id); if (!talk) throw new Error(`“${path.at(-1)}” comes after “${id}”, which is not in the list.`); const found = Math.max(0, ...(talk.after ?? []).map((one) => chain(one, [...path, id]) + 1)); depth.set(id, found); return found; };
  talks.forEach((talk) => chain(talk.id));
  const clash = (talk: Talk, day: string, from: number, room: string): string | undefined => {
    const to = from + talk.minutes, hours = sorted.find((one) => one.day === day); if (!hours || from < clockMinutes(hours.start) || to > clockMinutes(hours.end)) return 'it lies outside the hours';
    if (hours.breaks?.some(([a, b]) => from < clockMinutes(b) && to > clockMinutes(a))) return 'it runs into a break';
    const place = rooms.find((one) => one.id === room)!; if (talk.guests !== undefined && place.seats !== undefined && talk.guests > place.seats) return `${room} has too few seats`;
    const lacks = (talk.needs ?? []).filter((one) => !place.has?.includes(one)); if (lacks.length) return `${room} has no ${lacks.join(', ')}`;
    for (const who of talk.speakers ?? []) if (options.away?.[who]?.some((one) => one.day === day && from < clockMinutes(one.to ?? '24:00') && to > clockMinutes(one.from ?? '00:00'))) return `${who} is away`;
    for (const [id, other] of placed) if (id !== talk.id && other.day === day) { const near = from < other.to + pause && to + pause > other.from; if (near && other.room === room) return `${room} is taken`; const who = talk.speakers?.find((one) => byId.get(id)!.speakers?.includes(one)); if (near && who) return `${who} speaks at the same time or just before`; }
    for (const id of talk.after ?? []) { const before = placed.get(id); if (!before) return `“${id}” has no place yet`; if (before.day > day || (before.day === day && before.to > from)) return `it must come after “${id}”`; }
    return undefined;
  };
  const settled = talks.filter((talk) => talk.at), clashes: Array<{ id: string; why: string }> = [];
  for (const talk of settled) { const at = talk.at!, from = clockMinutes(at.start); if (!rooms.some((room) => room.id === at.room)) throw new Error(`“${talk.id}” is in room “${at.room}”, which is not in the list.`); placed.set(talk.id, { day: at.day, from, to: from + talk.minutes, room: at.room }); }
  for (const talk of settled) { const why = clash(talk, talk.at!.day, clockMinutes(talk.at!.start), talk.at!.room); if (why) clashes.push({ id: talk.id, why }); }
  const fits = (talk: Talk) => rooms.filter((room) => (talk.guests === undefined || room.seats === undefined || room.seats >= talk.guests) && (talk.needs ?? []).every((one) => room.has?.includes(one)));
  // The hardest to place come first: those others wait for, those with few rooms, the busiest speakers and the longest.
  const load = (talk: Talk) => Math.max(0, ...(talk.speakers ?? []).map((who) => talks.filter((one) => one.speakers?.includes(who)).length));
  for (const talk of talks.filter((one) => !one.at).sort((a, b) => chain(a.id) - chain(b.id) || fits(a).length - fits(b).length || load(b) - load(a) || b.minutes - a.minutes)) {
    const places = fits(talk); let best: { cost: number; day: string; from: number; room: string } | undefined; const reasons = new Map<string, number>();
    if (!places.length) { left.push({ id: talk.id, why: 'no room is large enough and has what it needs' }); continue; }
    sorted.forEach((hours, order) => { if (talk.days && !talk.days.includes(hours.day)) return; for (let from = Math.ceil(clockMinutes(hours.start) / every) * every; from + talk.minutes <= clockMinutes(hours.end); from += every) for (const room of places) {
      const why = clash(talk, hours.day, from, room.id); if (why) { reasons.set(why, (reasons.get(why) ?? 0) + 1); continue; }
      const same = talk.topic ? [...placed].filter(([id, one]) => one.day === hours.day && one.from < from + talk.minutes && one.to > from && byId.get(id)!.topic === talk.topic).length : 0, cost = order * 1_440 + from + same * 240 + Math.max(0, (room.seats ?? 0) - (talk.guests ?? 0)) / 10;
      if (!best || cost < best.cost) best = { cost, day: hours.day, from, room: room.id };
    } });
    if (best) placed.set(talk.id, { day: best.day, from: best.from, to: best.from + talk.minutes, room: best.room }); else left.push({ id: talk.id, why: [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'it is longer than any day' });
  }
  return { agenda: [...placed].map(([id, one]) => ({ id, title: byId.get(id)!.title ?? id, day: one.day, start: clock(one.from), end: clock(one.to), room: one.room, ...(byId.get(id)!.speakers ? { speakers: byId.get(id)!.speakers } : {}) })).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start) || a.room.localeCompare(b.room)), notPlaced: left, clashes };
}
/** Guests who wait, at the smallest table that takes them, in their turn, with an honest guess of when. Moments are minutes from now. */
export function seatGuests(parties: ReadonlyArray<{ id: string; size: number; waited?: number; needs?: readonly string[] }>, tables: ReadonlyArray<{ id: string; seats: number; freeIn?: number; has?: readonly string[] }>, stay = 75) {
  const free = tables.map((table) => ({ ...table, at: Math.max(table.freeIn ?? 0, 0) })), most = Math.max(0, ...tables.map((table) => table.seats));
  return [...parties].sort((a, b) => (b.waited ?? 0) - (a.waited ?? 0)).map((party) => {
    const fit = free.filter((table) => table.seats >= party.size && (party.needs ?? []).every((one) => table.has?.includes(one))).sort((a, b) => a.at - b.at || a.seats - b.seats)[0];
    if (!fit) return { id: party.id, size: party.size, table: null, why: party.size > most ? `no table has ${party.size} seats; join tables` : 'no table has what they need' };
    const minutes = fit.at; fit.at += stay; return { id: party.id, size: party.size, table: fit.id, now: minutes === 0, inMinutes: minutes };
  });
}
export interface SharedBill { people: Array<{ who: string; had: number; owes: number; paid?: number }>; total: number; give?: Array<{ from: string; to: string; amount: number }>; stillToPay?: number; paidTooMuch?: number }
/** A bill shared by what each had; tip, tax and discounts go by what each owes, to the cent. With `paid` it also says who gives whom how much, in few payments. */
export function splitBill(items: ReadonlyArray<{ what: string; amount: number; by?: readonly string[]; shares?: Readonly<Record<string, number>> }>, people: readonly string[], options: { tipPercent?: number; tip?: number; taxPercent?: number; discount?: number; paid?: Readonly<Record<string, number>>; currency?: string } = {}): SharedBill {
  const currency = options.currency ?? 'USD', own = people.map(() => 0); if (!people.length || new Set(people).size !== people.length) throw new Error('Name each person once.');
  for (const item of items) { const weights = people.map((who) => (item.shares ? item.shares[who] ?? 0 : !item.by?.length || item.by.includes(who) ? 1 : 0)), strange = [...(item.by ?? []), ...Object.keys(item.shares ?? {})].find((who) => !people.includes(who)); if (strange) throw new Error(`“${strange}” is not among the people.`); if (!weights.some(Boolean)) throw new Error(`Nobody had “${item.what}”.`); shareOut(toMinor(item.amount, currency), weights).forEach((part, index) => { own[index]! += part; }); }
  const goods = own.reduce((a, b) => a + b, 0), part = (percent?: number) => Math.round(Number((goods * (percent ?? 0) / 100).toPrecision(15))), extra = part(options.tipPercent) + part(options.taxPercent) + toMinor(options.tip ?? 0, currency) - toMinor(options.discount ?? 0, currency), more = shareOut(extra, goods > 0 ? own.map((one) => Math.max(one, 0)) : people.map(() => 1)), owes = own.map((one, index) => one + more[index]!), total = goods + extra;
  const row = people.map((who, index) => ({ who, had: fromMinor(own[index]!, currency), owes: fromMinor(owes[index]!, currency), ...(options.paid ? { paid: options.paid[who] ?? 0 } : {}) }));
  if (!options.paid) return { people: row, total: fromMinor(total, currency) };
  const strange = Object.keys(options.paid).find((who) => !people.includes(who)); if (strange) throw new Error(`“${strange}” is not among the people.`);
  const balance = people.map((who, index) => ({ who, left: toMinor(options.paid![who] ?? 0, currency) - owes[index]! })), open = balance.reduce((sum, one) => sum + one.left, 0), give: Array<{ from: string; to: string; amount: number }> = [];
  for (;;) { const least = balance.reduce((a, b) => (b.left < a.left ? b : a)), most = balance.reduce((a, b) => (b.left > a.left ? b : a)), amount = Math.min(-least.left, most.left); if (amount <= 0) break; least.left += amount; most.left -= amount; give.push({ from: least.who, to: most.who, amount: fromMinor(amount, currency) }); }
  return { people: row, total: fromMinor(total, currency), give, ...(open ? { [open < 0 ? 'stillToPay' : 'paidTooMuch']: fromMinor(Math.abs(open), currency) } : {}) };
}
