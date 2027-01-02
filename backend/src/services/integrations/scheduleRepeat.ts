/**
 * When a scheduled task runs: every so often, on days, weeks, months or years at one or several times, or once. Any of the
 * repeating ones can start on a date, end on a date, or stop after a number of runs. All dates and times are the person's own.
 */

export interface Limits {
  /** First day it may run (YYYY-MM-DD). For every N weeks or months it is also what they are counted from. */
  start?: string;
  /** Last day it may run (YYYY-MM-DD). */
  until?: string;
  /** Runs still to come, when it was set up to stop after a number of them. */
  left?: number;
}

export type Repeat =
  /** Every N minutes, optionally only on some days and between two times of day. */
  | ({ kind: 'every'; minutes: number; days?: number[]; from?: string; to?: string } & Limits)
  | ({ kind: 'daily'; time: string; also?: string[]; days?: number[]; everyWeeks?: number } & Limits)
  /** A date of the month (-1 is its last day), or the nth weekday of it (nth -1 is the last). Every 12 months is yearly. */
  | ({ kind: 'monthly'; time: string; also?: string[]; date?: number; weekday?: number; nth?: number; everyMonths?: number } & Limits)
  | { kind: 'once'; at: string };

export function validTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz.trim()) return 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

export function partsIn(tz: string, ms: number) {
  const out: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return { year: out.year!, month: out.month!, day: out.day!, hour: out.hour! % 24, minute: out.minute!, second: out.second! };
}

/** The instant at a wall-clock time in a time zone (daylight saving included). */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (ms: number) => { const p = partsIn(tz, ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  const first = guess - offset(guess);
  return guess - offset(first);
}

const timeOf = (value: unknown): string | null => typeof value === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim()) ? value.trim().padStart(5, '0') : null;
const dateOf = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return undefined;
  const at = Date.parse(`${value.trim()}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().startsWith(value.trim()) ? value.trim() : undefined;
};
const whole = (value: unknown, least: number, most: number): number | undefined => {
  const n = Number(value);
  return value !== null && value !== '' && Number.isInteger(n) && n >= least && n <= most ? n : undefined;
};
const weekdays = (value: unknown): number[] => Array.isArray(value) ? [...new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];

function limitsOf(r: Record<string, unknown>): Limits {
  const start = dateOf(r.start), until = dateOf(r.until), left = whole(r.left ?? r.times, 0, 100_000);
  for (const [given, read] of [[r.start, start], [r.until, until]]) if (given !== undefined && given !== null && given !== '' && !read) throw new Error('That date is not one on the calendar.');
  if (start && until && until < start) throw new Error('It would end before it starts.');
  return { ...(start ? { start } : {}), ...(until ? { until } : {}), ...(left !== undefined ? { left } : {}) };
}

function timesOf(r: Record<string, unknown>): { time: string; also?: string[] } {
  const all = [...new Set([r.time, ...(Array.isArray(r.also) ? r.also : [])].map(timeOf).filter((t): t is string => t !== null))].sort();
  if (!timeOf(r.time) || !all.length) throw new Error('Say what time of day it should run.');
  const [time, ...also] = all.slice(0, 24);
  return also.length ? { time: time!, also } : { time: time! };
}

export function parseRepeat(value: unknown): Repeat {
  const r = value as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') throw new Error('Say when it should run.');
  if (r.kind === 'every') {
    const minutes = Math.round(Number(r.minutes));
    if (!Number.isFinite(minutes) || minutes < 1) throw new Error('Say how often it should run.');
    const days = weekdays(r.days), from = timeOf(r.from), to = timeOf(r.to);
    if (from && to && to <= from) throw new Error('The end of the day’s window has to be later than its start.');
    return { kind: 'every', minutes: Math.min(minutes, 5_256_000), ...(days.length && days.length < 7 ? { days } : {}),
      ...(from ? { from } : {}), ...(to ? { to } : {}), ...limitsOf(r) };
  }
  if (r.kind === 'daily') {
    const days = weekdays(r.days), everyWeeks = whole(r.everyWeeks, 2, 52);
    return { kind: 'daily', ...timesOf(r), ...(days.length && days.length < 7 ? { days } : {}), ...(everyWeeks ? { everyWeeks } : {}), ...limitsOf(r) };
  }
  if (r.kind === 'monthly') {
    const weekday = whole(r.weekday, 0, 6), nth = r.nth === -1 ? -1 : whole(r.nth, 1, 5), date = r.date === -1 ? -1 : whole(r.date, 1, 31);
    if (date === undefined && (weekday === undefined || nth === undefined)) throw new Error('Say which day of the month it should run.');
    const everyMonths = whole(r.everyMonths, 2, 120);
    return { kind: 'monthly', ...timesOf(r), ...(date !== undefined ? { date } : { weekday: weekday!, nth: nth! }), ...(everyMonths ? { everyMonths } : {}), ...limitsOf(r) };
  }
  if (r.kind === 'once') {
    const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
    if (!Number.isFinite(at)) throw new Error('Say when it should run.');
    return { kind: 'once', at: new Date(at).toISOString() };
  }
  throw new Error('Say when it should run.');
}

/** Fixes what is counted from, when a task is first set up: every other week starts this week, every quarter this month. */
export function anchored(repeat: Repeat, tz: string, now = Date.now()): Repeat {
  if (repeat.kind === 'once' || repeat.start) return repeat;
  if (!((repeat.kind === 'daily' && repeat.everyWeeks) || (repeat.kind === 'monthly' && repeat.everyMonths))) return repeat;
  return { ...repeat, start: dayText(partsIn(tz, now)) };
}

const two = (n: number) => String(n).padStart(2, '0');
const dayText = (p: { year: number; month: number; day: number }) => `${p.year}-${two(p.month)}-${two(p.day)}`;
const DAY_MS = 86_400_000;

/** Whether a calendar day is one this task runs on. `day` is that date at midnight UTC, used only as a calendar date. */
function runsOn(repeat: Exclude<Repeat, { kind: 'once' }>, day: Date): boolean {
  const text = day.toISOString().slice(0, 10), weekday = day.getUTCDay();
  if (repeat.start && text < repeat.start) return false;
  if (repeat.kind === 'monthly') {
    const date = day.getUTCDate(), inMonth = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
    if (repeat.everyMonths && repeat.start) {
      const [year, month] = repeat.start.split('-').map(Number) as [number, number];
      if (((day.getUTCFullYear() - year) * 12 + day.getUTCMonth() + 1 - month) % repeat.everyMonths !== 0) return false;
    }
    // The 31st in a shorter month is that month's last day.
    if (repeat.date !== undefined) return date === (repeat.date === -1 ? inMonth : Math.min(repeat.date, inMonth));
    return weekday === repeat.weekday && (repeat.nth === -1 ? date + 7 > inMonth : Math.ceil(date / 7) === repeat.nth);
  }
  if (repeat.days?.length && !repeat.days.includes(weekday)) return false;
  if (repeat.kind === 'daily' && repeat.everyWeeks && repeat.start) {
    // Weeks run Monday to Sunday.
    const monday = (at: number) => at - ((new Date(at).getUTCDay() + 6) % 7) * DAY_MS;
    if (Math.round((monday(day.getTime()) - monday(Date.parse(`${repeat.start}T00:00:00Z`))) / (7 * DAY_MS)) % repeat.everyWeeks !== 0) return false;
  }
  return true;
}

const clockParts = (time: string) => time.split(':').map(Number) as [number, number];

/** The next time after `after`, or null when it has nothing left to do. */
export function nextRunAfter(repeat: Repeat, tz: string, after: number): number | null {
  if (repeat.kind === 'once') { const at = Date.parse(repeat.at); return at > after ? at : null; }
  if (repeat.left === 0) return null;
  const within = (at: number) => (repeat.until && dayText(partsIn(tz, at)) > repeat.until ? null : at);
  const plain = repeat.kind === 'every' && !repeat.days && !repeat.from && !repeat.to && !repeat.start;
  if (plain) return within(after + (repeat as { minutes: number }).minutes * 60_000);

  const candidate = repeat.kind === 'every' ? after + repeat.minutes * 60_000 : after;
  const today = partsIn(tz, candidate);
  let first = Date.UTC(today.year, today.month - 1, today.day);
  if (repeat.start) first = Math.max(first, Date.parse(`${repeat.start}T00:00:00Z`));
  // Far enough for the rarest rule: a weekday that a month has five times, every few years.
  for (let i = 0; i <= 3700; i++) {
    const day = new Date(first + i * DAY_MS);
    if (repeat.until && day.toISOString().slice(0, 10) > repeat.until) return null;
    if (!runsOn(repeat, day)) continue;
    const at = (time: string) => { const [hour, minute] = clockParts(time); return zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, minute, tz); };
    if (repeat.kind === 'every') {
      const open = at(repeat.from ?? '00:00'), close = repeat.to ? at(repeat.to) : at('23:59') + 59_999;
      if (candidate <= open) return open;
      if (candidate <= close) return candidate;
    } else {
      for (const time of [repeat.time, ...(repeat.also ?? [])]) { const when = at(time); if (when > after) return when; }
    }
  }
  return null;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const written = (date: string) => { const [y, m, d] = date.split('-').map(Number) as [number, number, number]; return `${d} ${MONTHS[m - 1]} ${y}`; };
const listed = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '';

export function describeRepeat(repeat: Repeat, tz: string): string {
  if (repeat.kind === 'once') return `once, on ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(repeat.at))}`;
  let words: string;
  if (repeat.kind === 'every') {
    const m = repeat.minutes;
    words = m % 1440 === 0 ? `every ${m / 1440 === 1 ? 'day' : `${m / 1440} days`}` : m % 60 === 0 ? `every ${m / 60 === 1 ? 'hour' : `${m / 60} hours`}` : m === 1 ? 'every minute' : `every ${m} minutes`;
    if (repeat.from || repeat.to) words += ` from ${repeat.from ?? '00:00'} to ${repeat.to ?? '23:59'}`;
    if (repeat.days) words += ` on ${listed(repeat.days.map((d) => DAY_NAMES[d]!))}`;
  } else {
    const at = `at ${listed([repeat.time, ...(repeat.also ?? [])])}`;
    if (repeat.kind === 'daily') {
      const days = repeat.days?.map((d) => DAY_NAMES[d]!);
      const weeks = repeat.everyWeeks ? (repeat.everyWeeks === 2 ? 'every other week' : `every ${repeat.everyWeeks} weeks`) : '';
      words = weeks ? `${weeks}${days ? ` on ${days.join(', ')}` : ''} ${at}` : `${days ? `every ${days.join(', ')}` : 'every day'} ${at}`;
    } else {
      const day = repeat.date === -1 ? 'the last day' : repeat.date !== undefined ? `the ${ordinal(repeat.date)}`
        : `the ${repeat.nth === -1 ? 'last' : ordinal(repeat.nth!)} ${DAY_NAMES[repeat.weekday!]}`;
      const every = repeat.everyMonths;
      if (every && every % 12 === 0 && repeat.start) {
        const month = MONTHS[Number(repeat.start.slice(5, 7)) - 1];
        words = `${every === 12 ? 'every year' : `every ${every / 12} years`} on ${day} of ${month} ${at}`;
      } else words = `${every ? `every ${every} months` : 'every month'} on ${day} ${at}`;
    }
  }
  if (repeat.start && Date.parse(`${repeat.start}T00:00:00Z`) > Date.now()) words += `, from ${written(repeat.start)}`;
  if (repeat.until) words += `, until ${written(repeat.until)}`;
  if (repeat.left !== undefined) words += repeat.left === 0 ? ', all runs done' : `, ${repeat.left} more ${repeat.left === 1 ? 'time' : 'times'}`;
  return words;
}

const AHEAD_MS = 62 * DAY_MS;
/** The coming run times for the calendar; a task that runs many times a day appears once for each of its days. */
export function upcomingRuns(repeat: Repeat, tz: string, first: string | null, now = Date.now()): string[] {
  if (!first) return [];
  const out: string[] = [];
  const often = repeat.kind === 'every' && repeat.minutes < 1440;
  // Runs still to come. A task that runs many times a day uses several of them up on each day shown.
  let left = repeat.kind === 'once' ? 1 : repeat.left ?? Infinity;
  const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const perDay = repeat.kind === 'every' && often ? Math.floor((clockMinutes(repeat.to ?? '23:59') - clockMinutes(repeat.from ?? '00:00')) / repeat.minutes) + 1 : 1;
  for (let at: number | null = Math.max(Date.parse(first), now); at !== null && at <= now + AHEAD_MS && out.length < 62 && left > 0; left -= perDay) {
    out.push(new Date(at).toISOString());
    if (repeat.kind !== 'every' || !often) { at = nextRunAfter(repeat, tz, at); continue; }
    if (repeat.days || repeat.from || repeat.to) {
      const day = partsIn(tz, at);
      // The first run of the next day it runs on.
      at = nextRunAfter(repeat, tz, zonedToUtc(day.year, day.month, day.day, 23, 59, tz) + 59_999 - repeat.minutes * 60_000);
    } else {
      at += DAY_MS;
      if (repeat.until && dayText(partsIn(tz, at)) > repeat.until) at = null;
    }
  }
  return out;
}
