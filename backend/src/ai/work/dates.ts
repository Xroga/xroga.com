/**
 * Days, work days, time zones and repeating dates, for every work engine beside this file. A day is plain text such as
 * 2027-03-28, so no clock or zone can move it; a moment is milliseconds. Written for Xroga; it needs no package.
 */
const DAY_MS = 86_400_000;
const two = (value: number) => String(value).padStart(2, '0');

export function dayNumber(day: string): number {
  if (day === undefined || day === null) throw new Error('A date is missing. Write it as 2027-03-28.');
  const found = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(String(day));
  const at = found ? Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])) : NaN;
  if (!found || new Date(at).toISOString().slice(0, 10) !== `${found[1]}-${found[2]}-${found[3]}`) throw new Error(`“${String(day)}” is not a date. Write it as 2027-03-28.`);
  return at / DAY_MS;
}
export const dayText = (number: number): string => new Date(number * DAY_MS).toISOString().slice(0, 10);
export const addDays = (day: string, days: number): string => dayText(dayNumber(day) + days);
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);
/** 0 is Sunday. */
export const weekday = (day: string): number => (((dayNumber(day) + 4) % 7) + 7) % 7;
export const monthEnd = (day: string): string => { const [year, month] = dayText(dayNumber(day)).split('-').map(Number) as [number, number]; return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10); };

/** The same date some months on. A 31st in a short month becomes its last day, and `keep` brings the 31st back later. */
export function addMonths(day: string, months: number, keep = Number(day.slice(8, 10))): string {
  const [year, month] = dayText(dayNumber(day)).split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${String(first.getUTCFullYear()).padStart(4, '0')}-${two(first.getUTCMonth() + 1)}-${two(Math.min(keep, last))}`;
}

const NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function weekdayNumber(name: string | number): number {
  const number = typeof name === 'number' ? name : NAMES.indexOf(String(name).trim().slice(0, 3).toLowerCase());
  if (!Number.isInteger(number) || number < 0 || number > 6) throw new Error(`“${name}” is not a day of the week. Use sun, mon, tue, wed, thu, fri or sat.`);
  return number;
}
export interface WorkWeek { workdays?: ReadonlyArray<string | number>; holidays?: readonly string[] }
export function workCalendar(week: WorkWeek = {}): { isWorkday(day: string): boolean; next(day: string): string; add(day: string, days: number): string; count(from: string, to: string): number } {
  const open = new Set((week.workdays?.length ? week.workdays : [1, 2, 3, 4, 5]).map(weekdayNumber));
  const closed = new Set((week.holidays ?? []).map((day) => dayText(dayNumber(day))));
  const isWorkday = (day: string) => open.has(weekday(day)) && !closed.has(day);
  const step = (day: string, by: number) => {
    let at = dayNumber(day);
    for (let tries = 0; tries < 4_000; tries += 1) { at += by; if (isWorkday(dayText(at))) return dayText(at); }
    throw new Error('There is no work day in the next ten years: check the work days and holidays.');
  };
  const next = (day: string) => (isWorkday(dayText(dayNumber(day))) ? dayText(dayNumber(day)) : step(day, 1));
  return {
    isWorkday, next,
    /** Work days on from a day. Zero gives the day itself, or the first work day after it. */
    add(day, days) { let at = days < 0 ? day : next(day); for (let left = Math.abs(Math.trunc(days)); left > 0; left -= 1) at = step(at, days < 0 ? -1 : 1); return at; },
    /** Work days from one day to another, both counted. */
    count(from, to) { let total = 0; for (let at = dayNumber(from); at <= dayNumber(to); at += 1) if (isWorkday(dayText(at))) total += 1; return total; },
  };
}

const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string): Intl.DateTimeFormat {
  let found = clocks.get(zone);
  if (!found) {
    try { found = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
    catch { throw new Error(`“${zone}” is not a time zone. Use a name such as Asia/Karachi or Europe/London.`); }
    clocks.set(zone, found);
  }
  return found;
}
/** What the clocks of a zone show at a moment, as if it were UTC. */
function wall(at: number, zone: string): number {
  const part: Record<string, number> = {};
  for (const { type, value } of clock(zone).formatToParts(at)) if (type !== 'literal') part[type] = Number(value);
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!) + (((at % 1000) + 1000) % 1000);
}
export function inZone(at: number, zone: string): { day: string; time: string; minutes: number } {
  const text = new Date(wall(at, zone)).toISOString();
  return { day: text.slice(0, 10), time: text.slice(11, 16), minutes: Number(text.slice(11, 13)) * 60 + Number(text.slice(14, 16)) };
}
/**
 * The moment a zone's clocks show this day and minute. When clocks jump forward over it, the time after the jump is
 * meant; when they show it twice, the first.
 */
export function zonedMoment(day: string, minutes: number, zone: string): number {
  const wanted = dayNumber(day) * DAY_MS + minutes * 60_000;
  const before = wanted - (wall(wanted - DAY_MS, zone) - (wanted - DAY_MS)), after = wanted - (wall(wanted + DAY_MS, zone) - (wanted + DAY_MS));
  const right = [before, after].filter((at) => wall(at, zone) === wanted);
  return right.length ? Math.min(...right) : Math.max(before, after);
}
export function clockMinutes(time: string): number {
  const found = /^(\d{1,2}):(\d{2})$/.exec(String(time).trim());
  const minutes = found ? Number(found[1]) * 60 + Number(found[2]) : NaN;
  if (!found || Number(found[2]) > 59 || minutes > 1440) throw new Error(`“${time}” is not a time. Write it as 09:30.`);
  return minutes;
}
/** A moment from text with its offset, or from a plain day and time in `zone`. */
export function moment(value: string | number, zone = 'UTC'): number {
  if (typeof value === 'number') return value;
  const plain = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(value.trim());
  if (plain) return zonedMoment(plain[1]!, plain[2] ? clockMinutes(plain[2]) : 0, zone) + Number(plain[3] ?? 0) * 1000;
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new Error(`“${value}” is not a date and time. Write it as 2027-03-28T09:30.`);
  return at;
}

export interface Repeat { start: string; every?: 'day' | 'week' | 'month' | 'year'; step?: number; on?: ReadonlyArray<string | number>; count?: number; until?: string; skip?: readonly string[] }
/** The days a repeating thing falls on, up to `most`. Counted from its start, so a window later in time still shows the right ones. */
export function repeatDays(rule: Repeat, from = rule.start, to?: string, most = 500): string[] {
  const every = rule.every ?? 'month', step = Math.max(1, Math.trunc(rule.step ?? 1)), out: string[] = [];
  const skip = new Set(rule.skip ?? []), last = [rule.until, to].filter((day): day is string => Boolean(day)).map(dayNumber).sort((a, b) => a - b)[0] ?? Infinity;
  const first = dayNumber(rule.start), begin = dayNumber(from), keep = Number(rule.start.slice(8, 10));
  if (last === Infinity && !rule.count) most = Math.min(most, 24);
  const on = every === 'week' ? [...new Set((rule.on?.length ? rule.on : [weekday(rule.start)]).map(weekdayNumber))].map((day) => (day + 6) % 7).sort((a, b) => a - b) : [0];
  const monday = first - ((weekday(rule.start) + 6) % 7);
  let made = 0;
  for (let round = 0; round < 40_000 && out.length < most; round += 1) for (const offset of on) {
    const at = every === 'day' ? first + round * step : every === 'week' ? monday + round * step * 7 + offset
      : dayNumber(addMonths(rule.start, round * step * (every === 'year' ? 12 : 1), keep));
    if (at < first) continue;
    made += 1;
    if (at > last || (rule.count && made > rule.count)) return out;
    if (at >= begin && !skip.has(dayText(at)) && out.length < most) out.push(dayText(at));
  }
  return out;
}
