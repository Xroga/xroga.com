/**
 * People at work: leave that is earned, carried over and lost; hours, breaks and overtime from clock times; time billed
 * at the rate of its day; a rota that respects rest. Studied in Batch 7 (Odoo, OpenProject, ERPNext, Kolibri); the code
 * is Xroga's own. The rules of a country are given by the person and never guessed.
 */
import { addDays, addMonths, dayNumber, dayText, daysBetween, inZone, moment, weekday, workCalendar, type WorkWeek } from './dates.js';
import { fromMinor, roundWhole, toMinor } from './money.js';

const near = (value: number, places = 2) => Number(value.toFixed(places)) || 0;
export interface LeavePlan {
  /** Days earned in a full year, and how often they are added. */ perYear: number; every?: 'month' | 'year' | 'day';
  /** More days after some years, such as { afterYears: 5, perYear: 25 }. */ later?: ReadonlyArray<{ afterYears: number; perYear: number }>;
  /** Added at the end of each period, or at its start. */ when?: 'end' | 'start'; most?: number;
  /** Day the leave year starts, such as 04-01. */ yearStarts?: string; carry?: number; /** Months after which carried days are lost. */ carryMonths?: number;
}
/** What someone has left on a day, with every step that led there. Days taken use carried days first. */
export function leaveBalance(plan: LeavePlan, person: { from: string; until?: string; share?: number }, taken: ReadonlyArray<{ day: string; days: number }>, today: string) {
  const every = plan.every ?? 'month', start = plan.yearStarts ?? '01-01', share = person.share ?? 1, steps: Array<{ day: string; change: number; why: string }> = [];
  if (!/^\d{2}-\d{2}$/.test(start)) throw new Error('Write the start of the leave year as 04-01.');
  if (!(share > 0 && share <= 1)) throw new Error('The share of full time is more than 0 and at most 1.');
  const last = person.until && dayNumber(person.until) < dayNumber(today) ? person.until : today, rate = (day: string) => { let found = plan.perYear; for (const one of [...(plan.later ?? [])].sort((a, b) => a.afterYears - b.afterYears)) if (dayNumber(addMonths(person.from, one.afterYears * 12)) <= dayNumber(day)) found = one.perYear; return found; };
  type Event = { day: string; order: number; do(): void };
  const events: Event[] = [];
  let own = 0, carried = 0, lost = 0, earned = 0, used = 0;
  const note = (day: string, change: number, why: string) => { if (Math.abs(change) > 1e-9) steps.push({ day, change: near(change, 3), why }); };
  const yearStart = (year: number) => addDays(`${year}-${start.slice(0, 2)}-01`, Number(start.slice(3)) - 1), firstYear = Number(person.from.slice(0, 4)) - 1, lastYear = Number(last.slice(0, 4)) + 1;
  const earn = (day: string, days: number) => { const add = plan.most === undefined ? days : Math.max(Math.min(days, plan.most - own - carried), 0); own += add; earned += add; note(day, add, add < days ? 'earned, up to the most allowed' : 'earned'); };
  for (let year = firstYear; year <= lastYear; year += 1) {
    const begin = yearStart(year), next = yearStart(year + 1), length = daysBetween(begin, next);
    if (dayNumber(begin) > dayNumber(person.from)) events.push({ day: begin, order: 0, do: () => { const keep = plan.carry === undefined ? own + carried : Math.min(own + carried, plan.carry), gone = own + carried - keep; if (gone > 0) { lost += gone; note(begin, -gone, 'lost at the turn of the leave year'); } carried = Math.max(keep, 0); own = Math.min(keep, 0); } });
    if (plan.carryMonths && plan.carry) { const end = addMonths(begin, plan.carryMonths); events.push({ day: end, order: 1, do: () => { if (carried > 0) { lost += carried; note(end, -carried, 'carried days ran out'); carried = 0; } } }); }
    // Each period gives its part of the year; one that is only partly worked gives the part of its days.
    const cuts: string[] = [begin];
    if (every === 'month') for (let month = 1; month < 12; month += 1) cuts.push(addMonths(begin, month)); else if (every === 'day') for (let at = 1; at < length; at += 1) cuts.push(addDays(begin, at));
    cuts.push(next);
    for (let at = 0; at + 1 < cuts.length; at += 1) {
      const from = cuts[at]!, to = cuts[at + 1]!, a = Math.max(dayNumber(from), dayNumber(person.from)), b = Math.min(dayNumber(to), person.until ? dayNumber(person.until) + 1 : Infinity);
      if (b <= a) continue;
      const early = plan.when === 'start', days = (every === 'month' ? 1 / 12 : every === 'day' ? 1 / length : 1) * (b - a) / daysBetween(from, to) * share, day = early ? dayText(a) : dayText(b === dayNumber(to) ? b - 1 : b - 1);
      events.push({ day, order: early ? 2 : 4, do: () => earn(day, days * rate(day)) });
    }
  }
  for (const one of taken) { if (!(one.days > 0)) throw new Error(`${one.day}: the days taken must be more than nothing.`); events.push({ day: one.day, order: 3, do: () => { const first = Math.min(Math.max(carried, 0), one.days); carried -= first; own -= one.days - first; used += one.days; note(one.day, -one.days, 'taken'); } }); }
  for (const event of events.filter((one) => dayNumber(one.day) <= dayNumber(last)).sort((a, b) => dayNumber(a.day) - dayNumber(b.day) || a.order - b.order)) event.do();
  const planned = taken.filter((one) => dayNumber(one.day) > dayNumber(last)).reduce((sum, one) => sum + one.days, 0);
  return { left: near(own + carried), carried: near(Math.max(carried, 0)), earned: near(earned), taken: near(used), lost: near(lost), planned: near(planned), ...(own + carried < -1e-9 ? { problem: 'More was taken than was earned by then.' } : {}), steps };
}
/** How many days of leave a time off costs: work days only, with half days. */
export function leaveDays(from: string, to: string, week: WorkWeek = {}, half?: 'first' | 'last' | 'both'): number {
  if (daysBetween(from, to) < 0) throw new Error('The leave ends before it starts.');
  const open = workCalendar(week), count = open.count(from, to);
  return Math.max(count - (half && half !== 'last' && open.isWorkday(from) ? 0.5 : 0) - (half && half !== 'first' && open.isWorkday(to) && (from !== to || half === 'last') ? 0.5 : 0), 0);
}
/** Who may be away together: refuses a day on which too few would be left. */
export function coverage(team: readonly string[], away: ReadonlyArray<{ person: string; from: string; to: string }>, ask: { person: string; from: string; to: string }, least: number, week: WorkWeek = {}) {
  const open = workCalendar(week), short: Array<{ day: string; there: number }> = [];
  for (let at = dayNumber(ask.from); at <= dayNumber(ask.to); at += 1) { const day = dayText(at); if (!open.isWorkday(day)) continue; const there = team.filter((one) => one !== ask.person && !away.some((off) => off.person === one && dayNumber(off.from) <= at && dayNumber(off.to) >= at)).length; if (there < least) short.push({ day, there }); }
  return { ok: !short.length, short };
}

export interface Clocked { person: string; in: string; out?: string; breakMinutes?: number }
export interface HourRules { zone?: string; /** Hours a day and a week before overtime. */ day?: number; week?: number; /** A break taken off when none is written: after this many hours, this many minutes. */ autoBreak?: ReadonlyArray<{ after: number; minutes: number }>; /** Night, such as ["22:00","06:00"]. */ night?: readonly [string, string]; roundTo?: number; weekStarts?: number; leastRest?: number }
/** Hours, overtime, night hours and what is wrong, from clock times. A shift over midnight counts for the day it began. */
export function workedHours(times: readonly Clocked[], rules: HourRules = {}) {
  const zone = rules.zone ?? 'UTC', problems: string[] = [], night = rules.night?.map((time) => { const [hour, minute] = time.split(':').map(Number) as [number, number]; return hour * 60 + minute; }) as [number, number] | undefined;
  const people = [...new Set(times.map((one) => one.person))].map((person) => {
    const mine = times.filter((one) => one.person === person).map((one) => ({ ...one, start: moment(one.in, zone), end: one.out ? moment(one.out, zone) : undefined })).sort((a, b) => a.start - b.start), days = new Map<string, { minutes: number; night: number }>();
    let before: number | undefined;
    for (const one of mine) {
      const { day } = inZone(one.start, zone);
      if (one.end === undefined) { problems.push(`${person}, ${day}: there is no end.`); continue; }
      if (one.end <= one.start || one.end - one.start > 24 * 3_600_000) { problems.push(`${person}, ${day}: it ends before it starts, or lasts more than a day.`); continue; }
      if (before !== undefined && one.start < before) { problems.push(`${person}, ${day}: two times overlap, and the second was left out.`); continue; }
      if (before !== undefined && rules.leastRest && one.start - before < rules.leastRest * 3_600_000 && inZone(before, zone).day !== day) problems.push(`${person}, ${day}: only ${near((one.start - before) / 3_600_000, 1)} hours of rest.`);
      before = one.end;
      const whole = (one.end - one.start) / 60_000, rest = one.breakMinutes ?? [...(rules.autoBreak ?? [])].sort((a, b) => b.after - a.after).find((step) => whole > step.after * 60)?.minutes ?? 0;
      let dark = 0;
      if (night) for (let at = one.start; at < one.end; at += 60_000 * 5) { const now = inZone(at, zone).minutes, inside = night[0] > night[1] ? now >= night[0] || now < night[1] : now >= night[0] && now < night[1]; if (inside) dark += Math.min(5, (one.end - at) / 60_000); }
      const minutes = Math.max(whole - rest, 0), step = rules.roundTo ?? 0, kept = step ? Math.round(minutes / step) * step : minutes, sum = days.get(day) ?? { minutes: 0, night: 0 };
      days.set(day, { minutes: sum.minutes + kept, night: sum.night + Math.min(dark, kept) });
    }
    const weeks = new Map<string, { minutes: number; over: number }>(), first = rules.weekStarts ?? 1;
    let over = 0;
    for (const [day, one] of days) { const extra = rules.day === undefined ? 0 : Math.max(one.minutes - rules.day * 60, 0), week = addDays(day, -((weekday(day) - first + 7) % 7)), sum = weeks.get(week) ?? { minutes: 0, over: 0 }; weeks.set(week, { minutes: sum.minutes + one.minutes, over: sum.over + extra }); }
    // An hour is overtime once: by the day, or by the week for what the days did not already count.
    for (const week of weeks.values()) over += week.over + (rules.week === undefined ? 0 : Math.max(week.minutes - week.over - rules.week * 60, 0));
    const total = [...days.values()].reduce((sum, one) => sum + one.minutes, 0);
    return { person, hours: near(total / 60), normal: near((total - over) / 60), overtime: near(over / 60), ...(night ? { night: near([...days.values()].reduce((sum, one) => sum + one.night, 0) / 60) } : {}), days: [...days].map(([day, one]) => ({ day, hours: near(one.minutes / 60) })) };
  });
  return { people, problems };
}

export interface TimeRate { person?: string; project?: string; from?: string; perHour: number }
/** What time costs and what may be billed, each hour at the rate that held on its day; the most exact rate wins, then the latest. */
export function billTime(entries: ReadonlyArray<{ person: string; project?: string; day: string; hours: number; billable?: boolean }>, rates: readonly TimeRate[], options: { currency?: string; roundUpTo?: number } = {}) {
  const without = new Set<string>(), lines = entries.map((entry) => {
    const fits = rates.filter((rate) => (!rate.person || rate.person === entry.person) && (!rate.project || rate.project === entry.project) && (!rate.from || dayNumber(rate.from) <= dayNumber(entry.day)));
    const exact = (rate: TimeRate) => (rate.person ? 2 : 0) + (rate.project ? 1 : 0), rate = fits.sort((a, b) => exact(b) - exact(a) || (b.from ?? '').localeCompare(a.from ?? ''))[0];
    const step = options.roundUpTo ? options.roundUpTo / 60 : 0, hours = step ? Math.ceil(Number((entry.hours / step).toFixed(6))) * step : entry.hours;
    if (!(entry.hours >= 0) || entry.hours > 24) throw new Error(`${entry.person}, ${entry.day}: ${entry.hours} hours cannot be right.`);
    if (!rate && entry.billable !== false) without.add(entry.person);
    return { ...entry, hours: near(hours, 4), rate: rate?.perHour ?? 0, amount: entry.billable === false ? 0 : fromMinor(roundWhole(hours * toMinor(rate?.perHour ?? 0, options.currency)), options.currency) };
  });
  const by = (key: 'person' | 'project') => [...new Set(lines.map((line) => line[key] ?? '(none)'))].map((name) => { const mine = lines.filter((line) => (line[key] ?? '(none)') === name); return { [key]: name, hours: near(mine.reduce((sum, line) => sum + line.hours, 0)), amount: fromMinor(mine.reduce((sum, line) => sum + toMinor(line.amount, options.currency), 0), options.currency) }; });
  return { lines, people: by('person'), projects: by('project'), total: fromMinor(lines.reduce((sum, line) => sum + toMinor(line.amount, options.currency), 0), options.currency), withoutRate: [...without] };
}

export interface Shift { id: string; day: string; start: string; end: string; needs?: number; skill?: string }
export interface Worker { id: string; skills?: readonly string[]; away?: ReadonlyArray<{ from: string; to: string }>; mostHours?: number; not?: ReadonlyArray<string | number> }
/** Fills a rota: skills, leave, rest and hours are kept, the hardest shifts first, and the work is shared evenly. What cannot be filled is said. */
export function rota(shifts: readonly Shift[], people: readonly Worker[], rules: { rest?: number; mostInRow?: number } = {}) {
  const minutes = (time: string) => { const [hour, minute] = time.split(':').map(Number) as [number, number]; return hour * 60 + (minute || 0); }, span = (shift: Shift): [number, number] => { const from = dayNumber(shift.day) * 1440 + minutes(shift.start), to = dayNumber(shift.day) * 1440 + minutes(shift.end); return [from, to <= from ? to + 1440 : to]; };
  const rest = (rules.rest ?? 11) * 60, row = rules.mostInRow ?? 6, has = new Map<string, Shift[]>(people.map((one) => [one.id, []])), names = new Map<string, string[]>(shifts.map((one) => [one.id, []]));
  const weekOf = (day: string) => addDays(day, -((weekday(day) + 6) % 7)), hours = (list: readonly Shift[]) => list.reduce((sum, one) => { const [from, to] = span(one); return sum + (to - from) / 60; }, 0);
  const may = (one: Worker, shift: Shift): boolean => {
    const mine = has.get(one.id)!, [from, to] = span(shift), day = dayNumber(shift.day);
    if ((shift.skill && !one.skills?.includes(shift.skill)) || one.away?.some((off) => dayNumber(off.from) <= day && dayNumber(off.to) >= day) || one.not?.some((off) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][weekday(shift.day)] === String(off).slice(0, 3).toLowerCase() || off === weekday(shift.day))) return false;
    if (mine.some((other) => { const [a, b] = span(other); if (from < b && a < to) return true; // Two shifts of one day may lie close, when the whole day still leaves the rest.
      return (from < b + rest && a < to + rest) && !(other.day === shift.day && Math.max(b, to) - Math.min(a, from) <= 1440 - rest); })) return false;
    if (one.mostHours !== undefined && hours(mine.filter((other) => weekOf(other.day) === weekOf(shift.day))) + (to - from) / 60 > one.mostHours) return false;
    const days = new Set(mine.map((other) => dayNumber(other.day))); let run = 1; for (let at = day - 1; days.has(at); at -= 1) run += 1; for (let at = day + 1; days.has(at); at += 1) run += 1;
    return run <= row;
  };
  const able = new Map(shifts.map((shift) => [shift.id, people.filter((one) => may(one, shift)).length - (shift.needs ?? 1)]));
  for (const shift of [...shifts].sort((a, b) => able.get(a.id)! - able.get(b.id)! || span(a)[0] - span(b)[0])) for (let need = shift.needs ?? 1; need > 0; need -= 1) {
    const free = people.filter((one) => !names.get(shift.id)!.includes(one.id) && may(one, shift)).sort((a, b) => hours(has.get(a.id)!) - hours(has.get(b.id)!) || (a.skills?.length ?? 0) - (b.skills?.length ?? 0) || a.id.localeCompare(b.id))[0];
    if (!free) break;
    has.get(free.id)!.push(shift); names.get(shift.id)!.push(free.id);
  }
  return { shifts: shifts.map((shift) => ({ id: shift.id, day: shift.day, people: names.get(shift.id)!, missing: (shift.needs ?? 1) - names.get(shift.id)!.length })), people: people.map((one) => ({ id: one.id, hours: near(hours(has.get(one.id)!)), shifts: has.get(one.id)!.length })), open: shifts.reduce((sum, shift) => sum + (shift.needs ?? 1) - names.get(shift.id)!.length, 0) };
}

export interface PayRule {
  name: string; /** One of these: a percentage, a fixed amount, or steps such as { from: 0, percent: 10 }, each rate for its own part. */ percent?: number; amount?: number; steps?: ReadonlyArray<{ from: number; percent: number }>;
  /** Counted on all pay, or on what is left after the rules that come before tax. */ of?: 'gross' | 'taxable'; beforeTax?: boolean; /** Free of it, and the most it is counted on. */ free?: number; most?: number; /** Paid by the employer on top. */ employer?: boolean; /** The limits are for a year. */ yearly?: boolean;
}
/** A payslip from the rules a person gives, in their order. It knows no country's law and guesses no rate. */
export function payslip(pay: { base: number; extras?: ReadonlyArray<{ name: string; amount: number; taxFree?: boolean }>; currency?: string; periods?: number }, rules: readonly PayRule[]) {
  const currency = pay.currency, small = (amount: number) => toMinor(amount, currency), big = (amount: number) => fromMinor(amount, currency), periods = pay.periods ?? 12, extras = pay.extras ?? [];
  if (!(periods > 0) || pay.base < 0) throw new Error('Pay and the number of pay days in a year must be more than nothing.');
  const gross = small(pay.base) + extras.reduce((sum, one) => sum + small(one.amount), 0), counted = gross - extras.filter((one) => one.taxFree).reduce((sum, one) => sum + small(one.amount), 0);
  let taxable = counted;
  const lines = rules.map((rule) => {
    if ([rule.percent, rule.amount, rule.steps].filter((one) => one !== undefined).length !== 1) throw new Error(`${rule.name}: give a percentage, an amount, or steps.`);
    const times = rule.yearly ? periods : 1, whole = (rule.of === 'taxable' ? taxable : counted) * times, capped = Math.max(Math.min(whole, rule.most === undefined ? Infinity : small(rule.most)) - small(rule.free ?? 0), 0);
    const steps = [...(rule.steps ?? [])].sort((a, b) => a.from - b.from), amount = rule.amount !== undefined ? small(rule.amount) : roundWhole((rule.percent !== undefined ? capped * rule.percent / 100 : steps.reduce((sum, step, index) => sum + Math.max(Math.min(capped, index + 1 < steps.length ? small(steps[index + 1]!.from) : Infinity) - small(step.from), 0) * step.percent / 100, 0)) / times);
    if (rule.beforeTax && !rule.employer) taxable = Math.max(taxable - amount, 0);
    return { name: rule.name, on: big(roundWhole(capped / times)), amount, employer: Boolean(rule.employer) };
  });
  const taken = lines.filter((one) => !one.employer).reduce((sum, one) => sum + one.amount, 0), top = lines.filter((one) => one.employer).reduce((sum, one) => sum + one.amount, 0);
  return { gross: big(gross), lines: lines.map((one) => ({ ...one, amount: big(one.amount) })), taken: big(taken), net: big(gross - taken), employerCost: big(gross + top), ...(taken > gross ? { problem: 'More is taken than was earned.' } : {}), note: 'Counted by the rules given, which are not checked against any law.' };
}
