/**
 * Plans that meet the real world: machines that do one job at a time, people with a limited day, value earned against
 * money spent, and a plan compared with its first version. Studied in Batch 7 (ERPNext, OpenProject, Odoo, Plane); the
 * code is Xroga's own.
 */
import { dayNumber, dayText, daysBetween, workCalendar, type WorkWeek } from './dates.js';
import { fromMinor, roundWhole, toMinor } from './money.js';

export interface Job { id: string; by?: string; urgent?: number; notBefore?: string; quantity?: number; steps: ReadonlyArray<{ on: string; minutes?: number; perPiece?: number; setUp?: number }> }
export interface Machine { id: string; kind?: string; hours?: number; count?: number; perHour?: number; off?: ReadonlyArray<{ from: string; to: string }> }
/** Puts every step of every job on a machine that is free, in the hours it is open. Jobs due first go first. Work may stop at closing time and go on the next day. */
export function planMachines(jobs: readonly Job[], machines: readonly Machine[], options: { from: string; currency?: string } & WorkWeek) {
  const week = workCalendar(options), start = dayNumber(options.from), units = machines.flatMap((one) => Array.from({ length: one.count ?? 1 }, (_, index) => ({ ...one, unit: (one.count ?? 1) > 1 ? `${one.id} ${index + 1}` : one.id, open: Math.round((one.hours ?? 8) * 60), busy: [] as Array<[number, number]> })));
  if (units.some((one) => !(one.open > 0))) throw new Error('A machine must be open for some hours.');
  // Time on each machine is counted in its own open minutes, so nights, holidays and repairs simply do not exist there.
  const calendar = new Map<string, string[]>(), dayOf = (unit: (typeof units)[number], at: number): string => { let days = calendar.get(unit.unit); if (!days) calendar.set(unit.unit, days = []); for (let next = days.length ? dayNumber(days.at(-1)!) + 1 : start; days.length <= at; next += 1) { if (next - start > 4_000) throw new Error(`${unit.unit} has no open days for this work in the next ten years.`); const day = dayText(next); if (week.isWorkday(day) && !unit.off?.some((off) => dayNumber(off.from) <= next && dayNumber(off.to) >= next)) days.push(day); } return days[at]!; };
  const clock = (unit: (typeof units)[number], at: number, end = false) => { const day = Math.floor((end ? at - 1 : at) / unit.open); return { day: dayOf(unit, day), minute: at - day * unit.open }; };
  /** The first open minute of a machine that is not before a day and minute on another one; all open at the same time and may close at different ones. */
  const after = (unit: (typeof units)[number], when: { day: string; minute: number }) => { let index = 0; while (dayNumber(dayOf(unit, index)) < dayNumber(when.day)) index += 1; return index * unit.open + (dayOf(unit, index) === when.day ? Math.min(when.minute, unit.open) : 0); };
  const plan: Array<{ job: string; step: number; machine: string; start: string; end: string; minutes: number }> = [], done = new Map<string, string>(), order = [...jobs].sort((a, b) => (b.urgent ?? 0) - (a.urgent ?? 0) || (a.by ?? '9999').localeCompare(b.by ?? '9999') || a.id.localeCompare(b.id));
  let cost = 0;
  for (const job of order) {
    let ready = { day: job.notBefore && dayNumber(job.notBefore) > start ? job.notBefore : options.from, minute: 0 };
    job.steps.forEach((step, index) => {
      const minutes = Math.ceil((step.setUp ?? 0) + (step.minutes ?? 0) + (step.perPiece ?? 0) * (job.quantity ?? 1)), able = units.filter((one) => one.id === step.on || one.kind === step.on);
      if (!able.length) throw new Error(`${job.id}: there is no machine “${step.on}”.`);
      if (!(minutes > 0)) throw new Error(`${job.id}, step ${index + 1}: it needs minutes.`);
      const tries = able.map((unit) => { let at = after(unit, ready); for (const [from, to] of unit.busy) { if (at + minutes <= from) break; if (at < to) at = to; } const end = clock(unit, at + minutes, true); return { unit, at, when: dayNumber(end.day) + end.minute / 1440 }; }).sort((a, b) => a.when - b.when || a.unit.busy.length - b.unit.busy.length)[0]!;
      const { unit, at } = tries, from = clock(unit, at), to = clock(unit, at + minutes, true);
      unit.busy.push([at, at + minutes]); unit.busy.sort((a, b) => a[0] - b[0]);
      cost += roundWhole(toMinor(unit.perHour ?? 0, options.currency) * minutes / 60);
      plan.push({ job: job.id, step: index + 1, machine: unit.unit, start: `${from.day} +${Math.floor(from.minute / 60)}h${String(from.minute % 60).padStart(2, '0')}`, end: `${to.day} +${Math.floor(to.minute / 60)}h${String(to.minute % 60).padStart(2, '0')}`, minutes });
      ready = to; done.set(job.id, to.day);
    });
  }
  const last = [...done.values()].sort().at(-1) ?? options.from;
  const load = units.map((unit) => { const used = unit.busy.reduce((sum, [from, to]) => sum + to - from, 0); let open = 0; for (let at = 0; dayNumber(dayOf(unit, at)) <= dayNumber(last); at += 1) open += unit.open; return { machine: unit.unit, hours: Number((used / 60).toFixed(2)), usedPercent: open ? Number((used / open * 100).toFixed(1)) : 0 }; }).sort((a, b) => b.usedPercent - a.usedPercent);
  return { finish: last, plan, jobs: order.map((job) => ({ id: job.id, ready: done.get(job.id) ?? options.from, ...(job.by ? { by: job.by, daysLate: Math.max(daysBetween(job.by, done.get(job.id) ?? options.from), 0) } : {}) })), late: order.filter((job) => job.by && dayNumber(done.get(job.id) ?? options.from) > dayNumber(job.by)).map((job) => job.id), machines: load, cost: fromMinor(cost, options.currency), note: '“+2h30” is the time after the machine opens that day. The order is a good one, not proven to be the best.' };
}

/** Who has more work than time, day by day or week by week, and who has room. */
export function workload(tasks: ReadonlyArray<{ id: string; person: string; from: string; to: string; hours: number }>, people: ReadonlyArray<{ id: string; hoursPerDay?: number; away?: ReadonlyArray<{ from: string; to: string }> }>, period: { from: string; to: string } & WorkWeek) {
  const week = workCalendar(period), problems: string[] = [];
  const out = people.map((person) => {
    const open = (day: string) => (week.isWorkday(day) && !person.away?.some((off) => dayNumber(off.from) <= dayNumber(day) && dayNumber(off.to) >= dayNumber(day)) ? person.hoursPerDay ?? 8 : 0), load = new Map<string, number>();
    for (const task of tasks.filter((one) => one.person === person.id)) {
      const days: string[] = []; for (let at = dayNumber(task.from); at <= dayNumber(task.to); at += 1) if (open(dayText(at))) days.push(dayText(at));
      if (!days.length) { problems.push(`${task.id}: ${person.id} has no work day in that time.`); continue; }
      for (const day of days) load.set(day, (load.get(day) ?? 0) + task.hours / days.length);
    }
    let have = 0, used = 0; const over: Array<{ day: string; hours: number; open: number }> = [];
    for (let at = dayNumber(period.from); at <= dayNumber(period.to); at += 1) { const day = dayText(at), hours = load.get(day) ?? 0; have += open(day); used += hours; if (hours > open(day) + 1e-9) over.push({ day, hours: Number(hours.toFixed(2)), open: open(day) }); }
    return { person: person.id, hours: Number(used.toFixed(2)), open: have, usedPercent: have ? Number((used / have * 100).toFixed(1)) : null, free: Number(Math.max(have - used, 0).toFixed(2)), over };
  });
  return { people: out, problems: [...problems, ...[...new Set(tasks.filter((task) => !people.some((one) => one.id === task.person)).map((task) => task.person))].map((name) => `${name} is not in the list of people.`)] };
}

/** Earned value: whether work and money keep up with the plan, and what it will cost in the end at this pace. */
export function earnedValue(tasks: ReadonlyArray<{ id: string; from: string; to: string; budget: number; done?: number; spent?: number }>, today: string, options: WorkWeek & { currency?: string } = {}) {
  const week = workCalendar(options), currency = options.currency;
  let planned = 0, earned = 0, spent = 0, whole = 0;
  const lines = tasks.map((task) => {
    if ((task.done ?? 0) < 0 || (task.done ?? 0) > 100) throw new Error(`${task.id}: done is a percentage from 0 to 100.`);
    const budget = toMinor(task.budget, currency), days = Math.max(week.count(task.from, task.to), 1), passed = dayNumber(today) < dayNumber(task.from) ? 0 : dayNumber(today) >= dayNumber(task.to) ? days : week.count(task.from, today), should = roundWhole(budget * passed / days), has = roundWhole(budget * (task.done ?? 0) / 100), cost = toMinor(task.spent ?? 0, currency);
    planned += should; earned += has; spent += cost; whole += budget;
    return { id: task.id, planned: fromMinor(should, currency), earned: fromMinor(has, currency), spent: fromMinor(cost, currency), behind: fromMinor(should - has, currency), over: fromMinor(cost - has, currency) };
  });
  const cpi = spent ? earned / spent : null, spi = planned ? earned / planned : null, big = (amount: number) => fromMinor(roundWhole(amount), currency);
  return { budget: big(whole), planned: big(planned), earned: big(earned), spent: big(spent), costIndex: cpi === null ? null : Number(cpi.toFixed(2)), timeIndex: spi === null ? null : Number(spi.toFixed(2)), likelyCost: cpi ? big(spent + (whole - earned) / cpi) : null, likelyOver: cpi ? big(spent + (whole - earned) / cpi - whole) : null, tasks: lines };
}
/** What moved between the first plan and the one of today. */
export function comparePlans(first: ReadonlyArray<{ id: string; name?: string; start: string; end: string }>, now: ReadonlyArray<{ id: string; name?: string; start: string; end: string }>) {
  const was = new Map(first.map((one) => [one.id, one])), is = new Map(now.map((one) => [one.id, one])), end = (list: typeof first) => list.map((one) => one.end).sort().at(-1);
  const moved = now.flatMap((one) => { const old = was.get(one.id); if (!old || (old.start === one.start && old.end === one.end)) return []; return [{ id: one.id, ...(one.name ? { name: one.name } : {}), startMoved: daysBetween(old.start, one.start), endMoved: daysBetween(old.end, one.end), longerBy: daysBetween(one.start, one.end) - daysBetween(old.start, old.end) }]; }).sort((a, b) => b.endMoved - a.endMoved);
  return { added: now.filter((one) => !was.has(one.id)).map((one) => one.id), removed: first.filter((one) => !is.has(one.id)).map((one) => one.id), moved, finishMoved: first.length && now.length ? daysBetween(end(first)!, end(now)!) : null };
}
