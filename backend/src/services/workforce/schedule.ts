/**
 * When an AI employee's recurring work runs. Kept apart from chat's scheduled tasks so neither changes the other's rules;
 * only the time-zone arithmetic is shared.
 */
import { zonedToUtc } from '../integrations/scheduledPrompts.js';

export type Schedule =
  | { kind: 'every'; minutes: number; until?: string }
  | { kind: 'daily'; times: string[]; days?: number[]; until?: string }
  /** A day of the month (-1 is the last day) or, with `week`, a weekday such as the first Monday. `months` narrows it to quarterly or yearly. */
  | { kind: 'monthly'; time: string; day?: number; week?: number; weekday?: number; months?: number[]; until?: string }
  | { kind: 'once'; at: string };

export const SHORTEST_MINUTES = 15;

function clock(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(text)) throw new Error('Say what time of day it should run.');
  return text.padStart(5, '0');
}
const numbers = (value: unknown, low: number, high: number) =>
  Array.isArray(value) ? [...new Set(value.map(Number).filter((n) => Number.isInteger(n) && n >= low && n <= high))].sort((a, b) => a - b) : [];
function whole(value: unknown, low: number, high: number, message: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < low || n > high) throw new Error(message);
  return n;
}
function lastDay(value: unknown): { until?: string } {
  if (value === undefined || value === null || value === '') return {};
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) throw new Error('That end date is not a date.');
  return { until: value };
}

export function parseSchedule(value: unknown): Schedule {
  const r = value as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') throw new Error('Say when it should run.');
  if (r.kind === 'every') {
    const minutes = Math.round(Number(r.minutes));
    if (!Number.isFinite(minutes) || minutes < SHORTEST_MINUTES) throw new Error(`The shortest interval is ${SHORTEST_MINUTES} minutes.`);
    return { kind: 'every', minutes: Math.min(minutes, 5_256_000), ...lastDay(r.until) };
  }
  if (r.kind === 'daily') {
    // `time` is how a single daily run was first stored.
    const times = [...new Set((Array.isArray(r.times) && r.times.length ? r.times : [r.time]).map(clock))].sort();
    if (times.length > 12) throw new Error('A schedule can run at up to 12 times a day.');
    const days = numbers(r.days, 0, 6);
    return { kind: 'daily', times, ...(days.length && days.length < 7 ? { days } : {}), ...lastDay(r.until) };
  }
  if (r.kind === 'monthly') {
    const months = numbers(r.months, 1, 12);
    const on = r.week !== undefined
      ? { week: Number(r.week) === -1 ? -1 : whole(r.week, 1, 4, 'Choose which week of the month.'), weekday: whole(r.weekday, 0, 6, 'Choose a weekday.') }
      : { day: Number(r.day) === -1 ? -1 : whole(r.day, 1, 31, 'Choose a day of the month.') };
    return { kind: 'monthly', time: clock(r.time), ...on, ...(months.length && months.length < 12 ? { months } : {}), ...lastDay(r.until) };
  }
  if (r.kind === 'once') {
    const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
    if (!Number.isFinite(at)) throw new Error('Say when it should run.');
    return { kind: 'once', at: new Date(at).toISOString() };
  }
  throw new Error('Say when it should run.');
}

const dayIn = (tz: string, ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

/** The next time after `after`, or null when nothing is left to run. */
export function nextRun(schedule: Schedule, tz: string, after: number): number | null {
  if (schedule.kind === 'once') { const at = Date.parse(schedule.at); return at > after ? at : null; }
  const kept = (at: number) => (schedule.until && dayIn(tz, at) > schedule.until ? null : at);
  if (schedule.kind === 'every') return kept(after + schedule.minutes * 60_000);
  const [year, month, date] = dayIn(tz, after).split('-').map(Number) as [number, number, number];
  const at = (y: number, m: number, d: number, time: string) => { const [h, min] = time.split(':').map(Number) as [number, number]; return zonedToUtc(y, m, d, h, min, tz); };
  if (schedule.kind === 'daily') {
    for (let i = 0; i <= 8; i++) {
      const day = new Date(Date.UTC(year, month - 1, date + i));
      if (schedule.days && !schedule.days.includes(day.getUTCDay())) continue;
      for (const time of schedule.times) {
        const next = at(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), time);
        if (next > after) return kept(next);
      }
    }
    return null;
  }
  for (let i = 0; i <= 24; i++) {
    const first = new Date(Date.UTC(year, month - 1 + i, 1));
    const y = first.getUTCFullYear(), m = first.getUTCMonth() + 1;
    if (schedule.months && !schedule.months.includes(m)) continue;
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let d: number;
    if (schedule.week !== undefined) {
      const opening = 1 + ((schedule.weekday! - first.getUTCDay() + 7) % 7);
      d = schedule.week === -1 ? opening + 7 * Math.floor((length - opening) / 7) : opening + 7 * (schedule.week - 1);
    } else d = schedule.day === -1 ? length : Math.min(schedule.day!, length); // the 31st means the last day of a shorter month
    const next = at(y, m, d, schedule.time);
    if (next > after) return kept(next);
  }
  return null;
}
