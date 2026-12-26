/**
 * Appointments: which times are really free, across people, time zones and clock changes, and bookings that cannot be
 * made twice. Studied in Batch 7 (Cal.diy, Frappe CRM); the code is Xroga's own.
 */
import { addDays, clockMinutes, dayNumber, dayText, inZone, moment, repeatDays, weekday, weekdayNumber, zonedMoment, type Repeat } from './dates.js';

const MINUTE = 60_000;
export type Hours = Readonly<Record<string, ReadonlyArray<readonly [string, string]>>>;
export interface Busy { start: string | number; end: string | number }
export interface Person {
  id?: string; zone?: string;
  /** { mon: [['09:00', '12:00'], ['13:00', '17:00']] }; a day left out is closed. An end before its start is after midnight. */
  hours?: Hours;
  /** Other hours for one date; an empty list closes it. */
  dates?: Hours; busy?: readonly Busy[]; weight?: number;
  /** Where they are on some days: the same hours, by the clock there. */ travel?: ReadonlyArray<{ from: string; to: string; zone: string }>;
  /** Days off, both included, and who stands in. */ away?: ReadonlyArray<{ from: string; to: string; standIn?: string }>;
  before?: number; after?: number; mostPerDay?: number;
}
export interface TimesAsk { from: string; to: string; minutes: number; every?: number; before?: number; after?: number; notice?: number; now?: string | number; showIn?: string; most?: number }
export interface FreeTime { start: string; end: string; day: string; time: string; people?: string[] }
type Span = [number, number];

function openSpans(person: Person, from: string, to: string): Span[] {
  const zone = person.zone ?? 'UTC', week = new Map(Object.entries(person.hours ?? { mon: [['09:00', '17:00']], tue: [['09:00', '17:00']], wed: [['09:00', '17:00']], thu: [['09:00', '17:00']], fri: [['09:00', '17:00']] }).map(([day, hours]) => [weekdayNumber(day), hours]));
  const out: Span[] = [];
  // A day earlier, for hours that run past midnight and for people in a zone that is ahead.
  for (let at = dayNumber(from) - 1; at <= dayNumber(to) + 1; at += 1) {
    const day = dayText(at), there = person.travel?.find((one) => day >= one.from && day <= one.to)?.zone ?? zone;
    if (person.away?.some((one) => day >= one.from && day <= one.to)) continue;
    for (const [start, end] of person.dates?.[day] ?? week.get(weekday(day)) ?? []) {
      const a = clockMinutes(start), b = clockMinutes(end);
      out.push([zonedMoment(day, a, there), b > a ? zonedMoment(day, b, there) : zonedMoment(addDays(day, 1), b, there)]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const joined: Span[] = [];
  for (const span of out) { const last = joined.at(-1); if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]); else joined.push([...span]); }
  return joined;
}
/** The spans in which a meeting of this length may begin. */
function startSpans(person: Person, ask: TimesAsk): Span[] {
  const zone = person.zone ?? 'UTC', length = ask.minutes * MINUTE, before = Math.max(ask.before ?? 0, person.before ?? 0) * MINUTE, after = Math.max(ask.after ?? 0, person.after ?? 0) * MINUTE;
  let spans = openSpans(person, ask.from, ask.to).map(([a, b]): Span => [a, b - length]).filter(([a, b]) => b >= a);
  const counted = new Map<string, number>();
  for (const one of person.busy ?? []) {
    const start = moment(one.start, zone), end = moment(one.end, zone);
    if (!(end > start)) continue;
    counted.set(inZone(start, zone).day, (counted.get(inZone(start, zone).day) ?? 0) + 1);
    // A start is wrong between these two moments, and right on either of them.
    const no: Span = [start - length - after, end + before];
    spans = spans.flatMap(([a, b]): Span[] => [...(no[0] >= a ? [[a, Math.min(no[0], b)] as Span] : []), ...(no[1] <= b ? [[Math.max(no[1], a), b] as Span] : [])]);
  }
  if (person.mostPerDay !== undefined) for (const [day, count] of counted) if (count >= person.mostPerDay) {
    const a0 = zonedMoment(day, 0, zone), b0 = zonedMoment(addDays(day, 1), 0, zone);
    spans = spans.flatMap(([a, b]): Span[] => (b < a0 || a >= b0 ? [[a, b]] : [...(a < a0 ? [[a, a0 - 1] as Span] : []), ...(b >= b0 ? [[b0, b] as Span] : [])]));
  }
  return spans;
}
/** What to tell a guest who asks for someone on a day: whether they are away, until when, and who stands in; a stand-in who is away too passes it on. */
export function awayOn(people: readonly Person[], id: string, day: string): { away: boolean; back?: string; standIn?: string } {
  const off = (who: string, at: string) => people.find((one) => one.id === who)?.away?.find((one) => at >= one.from && at <= one.to), first = off(id, day);
  if (!first) return { away: false };
  let back = addDays(first.to, 1); for (let next = off(id, back); next; next = off(id, back)) back = addDays(next.to, 1);
  const seen = new Set([id]); let standIn = first.standIn; while (standIn && !seen.has(standIn) && off(standIn, day)) { seen.add(standIn); standIn = off(standIn, day)!.standIn; }
  return { away: true, back, ...(standIn && !seen.has(standIn) ? { standIn } : {}) };
}
const both = (one: readonly Span[], two: readonly Span[]): Span[] => one.flatMap(([a, b]) => two.map(([c, d]): Span => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => y >= x));

/**
 * Free times to offer. need 'all' wants everyone there, 'one' wants anyone and says who is free. Times begin on the
 * hour, half hour or quarter as `every` allows, read on the clock of the first person. from and to are days in showIn.
 */
export function freeTimes(people: Person | readonly Person[], ask: TimesAsk, need: 'all' | 'one' = 'all'): FreeTime[] {
  const list = Array.isArray(people) ? people as readonly Person[] : [people as Person];
  if (!list.length) return [];
  if (!(ask.minutes > 0)) throw new Error('A meeting needs a length above zero.');
  if (dayNumber(ask.to) - dayNumber(ask.from) > 370 || ask.to < ask.from) throw new Error('Ask for at most one year at a time, from the earlier day to the later.');
  const every = Math.max(1, Math.trunc(ask.every ?? ask.minutes)), grid = [60, 30, 20, 15, 10, 5].find((size) => every % size === 0) ?? 1, clock = list[0]!.zone ?? 'UTC', show = ask.showIn ?? clock;
  const earliest = Math.max(ask.now === undefined ? -Infinity : moment(ask.now, clock) + (ask.notice ?? 0) * MINUTE, zonedMoment(ask.from, 0, show)), latest = zonedMoment(addDays(ask.to, 1), 0, show);
  const spans = list.map((person) => startSpans(person, ask)), found = new Map<number, string[]>();
  const groups = need === 'all' ? [spans.reduce(both)] : spans;
  groups.forEach((group, index) => {
    for (const [a, b] of group) {
      let at = Math.ceil(Math.max(a, earliest) / MINUTE) * MINUTE;
      const off = inZone(at, clock).minutes % grid;
      if (off) at += (grid - off) * MINUTE;
      for (; at <= b && at < latest; at += every * MINUTE) {
        const free = found.get(at) ?? [];
        found.set(at, need === 'all' ? list.map((person, place) => person.id ?? String(place + 1)) : [...new Set([...free, list[index]!.id ?? String(index + 1)])]);
      }
    }
  });
  return [...found].sort((a, b) => a[0] - b[0]).slice(0, ask.most ?? 2_000).map(([at, who]) => {
    const shown = inZone(at, show);
    return { start: new Date(at).toISOString(), end: new Date(at + ask.minutes * MINUTE).toISOString(), day: shown.day, time: shown.time, ...(list.length > 1 ? { people: who } : {}) };
  });
}

export interface Booking { id: string; key?: string; start: string; end: string; person: string; guest?: string; state: 'booked' | 'cancelled'; movedFrom?: string[]; version: number }
/** Whose turn it is: the one with the fewest bookings for their weight, then the one who has waited longest. */
export function pickPerson(free: readonly string[], bookings: readonly Booking[], people: readonly Person[] = []): string | undefined {
  const facts = free.map((id, order) => { const own = bookings.filter((one) => one.person === id && one.state === 'booked'); return { id, order, load: own.length / Math.max(people.find((person) => person.id === id)?.weight ?? 1, 0.01), last: own.reduce((top, one) => (one.start > top ? one.start : top), '') }; });
  return facts.sort((a, b) => a.load - b.load || a.last.localeCompare(b.last) || a.order - b.order)[0]?.id;
}
/**
 * createBookings({ people, minutes, seats, bookings }): book() answers { booking } or { problem: 'taken' | 'closed' }. The same
 * key books once, however often it is sent. On a server run it inside one database transaction, or keep a unique rule on
 * person and start, since two servers do not see each other's memory.
 */
export function createBookings(setup: { people: readonly Person[]; minutes: number; every?: number; before?: number; after?: number; notice?: number; seats?: number; bookings?: readonly Booking[] }) {
  const all = (setup.bookings ?? []).map((one) => ({ ...one })), seats = setup.seats ?? 1;
  const busyFor = (person: Person, without?: string, joining?: number): Person => ({ ...person, busy: [...(person.busy ?? []), ...all.filter((one) => one.state === 'booked' && one.person === person.id && one.id !== without
    // Another guest may join a group meeting that still has a seat.
    && !(joining !== undefined && Date.parse(one.start) === joining && all.filter((other) => other.state === 'booked' && other.person === person.id && other.start === one.start && other.id !== without).length < seats))] });
  const freeAt = (start: number, now: string | number | undefined, person?: string, without?: string) => setup.people.filter((one) => person === undefined || one.id === person).filter((one) => {
    const day = inZone(start, one.zone ?? 'UTC').day;
    return startSpans(busyFor(one, without, start), { ...setup, from: day, to: day }).some(([a, b]) => start >= a && start <= b);
  }).filter(() => now === undefined || start >= moment(now) + (setup.notice ?? 0) * MINUTE).map((one) => one.id!);
  const times = (ask: Omit<TimesAsk, 'minutes'>, need: 'all' | 'one' = 'one', without?: string) => freeTimes(setup.people.map((one) => busyFor(one, without)), { every: setup.every, before: setup.before, after: setup.after, notice: setup.notice, ...ask, minutes: setup.minutes }, need);
  return {
    times,
    book(wish: { key: string; start: string | number; person?: string; guest?: string; now?: string | number }): { booking?: Booking; problem?: 'taken' | 'closed' } {
      const before = all.find((one) => one.key === wish.key);
      if (before) return { booking: { ...before } };
      const start = moment(wish.start), free = freeAt(start, wish.now, wish.person);
      if (!free.length) return { problem: setup.people.some((one) => (wish.person === undefined || one.id === wish.person) && startSpans(one, { ...setup, from: inZone(start, one.zone ?? 'UTC').day, to: inZone(start, one.zone ?? 'UTC').day }).some(([a, b]) => start >= a && start <= b)) && !(wish.now !== undefined && start < moment(wish.now) + (setup.notice ?? 0) * MINUTE) ? 'taken' : 'closed' };
      const booking: Booking = { id: `b${all.length + 1}-${start.toString(36)}`, key: wish.key, start: new Date(start).toISOString(), end: new Date(start + setup.minutes * MINUTE).toISOString(), person: wish.person ?? pickPerson(free, all, setup.people)!, ...(wish.guest ? { guest: wish.guest } : {}), state: 'booked', version: 0 };
      all.push(booking);
      return { booking: { ...booking } };
    },
    /** Moves a booking and keeps where it was. The old time is free again at once. */
    move(id: string, to: string | number, now?: string | number): { booking?: Booking; problem?: 'taken' | 'cancelled' } {
      const one = all.find((booking) => booking.id === id);
      if (!one || one.state === 'cancelled') return { problem: 'cancelled' };
      const start = moment(to);
      if (start === Date.parse(one.start)) return { booking: { ...one } };
      const free = freeAt(start, now, undefined, id);
      if (!free.length) return { problem: 'taken' };
      Object.assign(one, { movedFrom: [...(one.movedFrom ?? []), one.start], start: new Date(start).toISOString(), end: new Date(start + setup.minutes * MINUTE).toISOString(), person: free.includes(one.person) ? one.person : pickPerson(free, all, setup.people)!, version: one.version + 1 });
      return { booking: { ...one } };
    },
    cancel(id: string): Booking | undefined { const one = all.find((booking) => booking.id === id); if (one && one.state !== 'cancelled') { one.state = 'cancelled'; one.version += 1; } return one && { ...one }; },
    all: () => all.map((one) => ({ ...one })),
  };
}
/** Times for a repeating meeting: the same clock time on each day, also after the clocks change. */
export const repeatTimes = (rule: Repeat & { time: string; zone: string; minutes: number }, from?: string, to?: string) =>
  repeatDays(rule, from, to).map((day) => { const start = zonedMoment(day, clockMinutes(rule.time), rule.zone); return { start: new Date(start).toISOString(), end: new Date(start + rule.minutes * MINUTE).toISOString(), day }; });

export interface CalendarEvent { id: string; title: string; start: string; end: string; note?: string; place?: string; link?: string; version?: number; cancelled?: boolean; organizer?: string }
const stamp = (at: string | number) => new Date(moment(at)).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escaped = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function folded(line: string): string {
  const out: string[] = [];
  let part = '', size = 0;
  for (const letter of line) { const code = letter.codePointAt(0)!, bytes = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4; if (size + bytes > 74) { out.push(part); part = ' '; size = 1; } part += letter; size += bytes; }
  return [...out, part].join('\r\n');
}
/** A calendar file (.ics) that Google, Apple and Outlook open. The same id with a higher version changes or cancels an event already added. */
export function calendarFile(events: readonly CalendarEvent[], name = 'Bookings', now: string | number = events[0]?.start ?? 0): string {
  const gone = events.length > 0 && events.every((event) => event.cancelled);
  return [ 'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bookings//EN', `METHOD:${gone ? 'CANCEL' : 'PUBLISH'}`, `X-WR-CALNAME:${escaped(name)}`, ...events.flatMap((event) => ['BEGIN:VEVENT', `UID:${escaped(event.id)}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(event.start)}`, `DTEND:${stamp(event.end)}`, `SEQUENCE:${event.version ?? 0}`, `SUMMARY:${escaped(event.title)}`,
    ...(event.note ? [`DESCRIPTION:${escaped(event.note)}`] : []), ...(event.place ? [`LOCATION:${escaped(event.place)}`] : []), ...(event.link && /^https?:\/\/\S+$/.test(event.link) ? [`URL:${event.link}`] : []), ...(event.organizer && /^[^\s@,;:]+@[^\s@,;:]+$/.test(event.organizer) ? [`ORGANIZER:mailto:${event.organizer}`] : []), `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT']), 'END:VCALENDAR'].map(folded).join('\r\n') + '\r\n';
}
/** The events of a calendar file between two days, repeating ones laid out. What repeats in a way not known here is listed under unread. */
export function readCalendar(text: string, from: string, to: string, zone = 'UTC'): { events: Array<{ id: string; title: string; start: string; end: string }>; unread: string[] } {
  const events: Array<{ id: string; title: string; start: string; end: string }> = [], unread: string[] = [];
  const begin = zonedMoment(from, 0, zone), finish = zonedMoment(addDays(to, 1), 0, zone);
  const bodies = text.replace(/\r?\n[ \t]/g, '').split(/^BEGIN:VEVENT\s*$/m).slice(1).map((body) => body.split(/^END:VEVENT\s*$/m)[0]!);
  const changed = new Set<string>();
  const read = bodies.map((body) => {
    const lines = body.replace(/^BEGIN:VALARM\s*$[\s\S]*?^END:VALARM\s*$/gm, '').split(/\r?\n/);
    const get = (name: string) => { const line = lines.find((one) => new RegExp(`^${name}[;:]`, 'i').test(one)); if (!line) return undefined; const cut = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/); return { value: line.slice(cut + 1).trim(), inside: line.slice(0, cut) }; };
    const when = (found: { value: string; inside: string }) => { const part = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(found.value.split(',')[0]!); if (!part) throw new Error('unread date'); const day = `${part[1]}-${part[2]}-${part[3]}`, minutes = Number(part[4] ?? 0) * 60 + Number(part[5] ?? 0); let own = part[7] ? 'UTC' : /TZID="?([^";:]+)/i.exec(found.inside)?.[1] ?? zone; try { inZone(0, own); } catch { own = zone; } return { day, minutes, zone: own, whole: !part[4], at: zonedMoment(day, minutes, own) }; };
    return { get, when, lines, id: get('UID')?.value ?? '', title: (get('SUMMARY')?.value ?? '').replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1') };
  });
  // One changed day of a repeating event is its own entry; the day it replaces is left out of the series.
  for (const one of read) { const day = one.get('RECURRENCE-ID'); if (day) try { changed.add(`${one.id}|${one.when(day).at}`); } catch { /* listed below */ } }
  for (const one of read) try {
    if (/^CANCELLED$/i.test(one.get('STATUS')?.value ?? '') || /^TRANSPARENT$/i.test(one.get('TRANSP')?.value ?? '')) continue;
    const start = one.when(one.get('DTSTART')!), ending = one.get('DTEND'), lasts = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(one.get('DURATION')?.value ?? '');
    const length = ending ? one.when(ending).at - start.at : lasts ? ((Number(lasts[1] ?? 0) * 7 + Number(lasts[2] ?? 0)) * 1440 + Number(lasts[3] ?? 0) * 60 + Number(lasts[4] ?? 0)) * MINUTE : start.whole ? 1440 * MINUTE : 0;
    const rule = one.get('RRULE')?.value, put = (at: number) => { if (at + length > begin && at < finish) events.push({ id: one.id, title: one.title, start: new Date(at).toISOString(), end: new Date(at + length).toISOString() }); };
    if (!rule) { put(start.at); continue; }
    const part = Object.fromEntries(rule.split(';').map((piece) => piece.split('=') as [string, string])), every = ({ DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as Record<string, Repeat['every']>)[part.FREQ ?? ''];
    const days = part.BYDAY?.split(',');
    if (!every || Object.keys(part).some((name) => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST', 'BYMONTHDAY', 'BYMONTH'].includes(name)) || (days && (every !== 'week' || days.some((day) => day.length !== 2))) || (part.BYMONTHDAY && Number(part.BYMONTHDAY) !== Number(start.day.slice(8))) || (part.BYMONTH && every !== 'year')) { unread.push(`${one.title || one.id}: ${rule}`); continue; }
    const names: Record<string, string> = { SU: 'sun', MO: 'mon', TU: 'tue', WE: 'wed', TH: 'thu', FR: 'fri', SA: 'sat' };
    const until = part.UNTIL ? `${part.UNTIL.slice(0, 4)}-${part.UNTIL.slice(4, 6)}-${part.UNTIL.slice(6, 8)}` : undefined;
    const skip = one.lines.filter((line) => /^EXDATE/i.test(line)).flatMap((line) => line.slice(line.indexOf(':') + 1).split(',').map((value) => one.when({ value, inside: line }).at));
    for (const day of repeatDays({ start: start.day, every, step: Number(part.INTERVAL ?? 1), ...(days ? { on: days.map((name) => names[name]!) } : {}), ...(part.COUNT ? { count: Number(part.COUNT) } : {}), ...(until ? { until } : {}) }, addDays(from, -Math.ceil(length / 86_400_000) - 1) < start.day ? start.day : addDays(from, -Math.ceil(length / 86_400_000) - 1), addDays(to, 1), 2_000)) {
      const at = zonedMoment(day, start.minutes, start.zone);
      if (!skip.includes(at) && !changed.has(`${one.id}|${at}`)) put(at);
    }
  } catch { unread.push(one.title || one.id || 'an event'); }
  return { events: events.sort((a, b) => a.start.localeCompare(b.start)), unread };
}
