/**
 * Machines, vehicles and buildings: what is due by date or by use, how often things break and how long they stand still.
 * Studied in Batch 7 (Odoo, ERPNext); the code is Xroga's own.
 */
import { addDays, addMonths, daysBetween } from './dates.js';

export interface Upkeep { id: string; name?: string; everyDays?: number; everyMonths?: number; /** After so many kilometres, hours or pieces. */ everyUse?: number; last?: { day: string; use?: number } }
export interface Asset { id: string; name?: string; since?: string; /** The counter as it was read. */ readings?: ReadonlyArray<{ day: string; use: number }>; jobs?: readonly Upkeep[]; /** Days on which something runs out: a warranty, an insurance, an inspection. */ until?: Readonly<Record<string, string>> }
export interface UpkeepRow { asset: string; job: string; state: 'overdue' | 'soon' | 'later' | 'unknown'; day?: string; by?: string; useLeft?: number; notes?: string[] }
/** What must be done, soonest first. A job due by date and by use is due by whichever comes first; the day a counter will reach its mark is reckoned from the readings. */
export function upkeepDue(assets: readonly Asset[], today: string, soonDays = 14) {
  const rows = assets.flatMap((asset) => {
    const readings = [...(asset.readings ?? [])].sort((a, b) => a.day.localeCompare(b.day)), last = readings.at(-1), problems = readings.some((one, index) => index > 0 && one.use < readings[index - 1]!.use) ? ['the counter went down, so its use cannot be trusted'] : [];
    // The newest quarter of a year tells more than years ago.
    const start = readings.find((one) => last && daysBetween(one.day, last.day) <= 90 && one !== last) ?? readings.at(-2), perDay = last && start && last.day > start.day && last.use >= start.use ? (last.use - start.use) / daysBetween(start.day, last.day) : undefined, now = last && perDay !== undefined ? last.use + perDay * Math.max(daysBetween(last.day, today), 0) : last?.use;
    const state = (day: string) => (day < today ? 'overdue' as const : daysBetween(today, day) <= soonDays ? 'soon' as const : 'later' as const);
    const jobs = (asset.jobs ?? []).map((job): UpkeepRow => {
      const from = job.last?.day ?? asset.since, days: Array<{ day: string; by: string }> = [], notes = [...problems];
      if (!job.everyDays && !job.everyMonths && !job.everyUse) throw new Error(`“${job.name ?? job.id}” does not say how often.`);
      if ((job.everyDays || job.everyMonths) && !from) notes.push('nobody wrote when it was last done'); else { if (job.everyDays) days.push({ day: addDays(from!, job.everyDays), by: 'date' }); if (job.everyMonths) days.push({ day: addMonths(from!, job.everyMonths), by: 'date' }); }
      let left: number | undefined;
      if (job.everyUse) { const mark = (job.last?.use ?? (job.last ? NaN : 0)) + job.everyUse; if (now === undefined || Number.isNaN(mark)) notes.push('there is no counter reading for it'); else { left = Math.round(mark - now); if (left <= 0) days.push({ day: addDays(today, -1), by: 'use' }); else if (perDay) days.push({ day: addDays(today, Math.min(Math.floor(left / perDay), 36_500)), by: 'use' }); } }
      const first = days.sort((a, b) => a.day.localeCompare(b.day))[0];
      return { asset: asset.name ?? asset.id, job: job.name ?? job.id, state: first ? state(first.day) : 'unknown' as const, ...(first ? (first.by === 'use' && left! <= 0 ? { by: 'use' } : { day: first.day, by: first.by }) : {}), ...(left !== undefined ? { useLeft: left } : {}), ...(notes.length ? { notes } : {}) };
    });
    return [...jobs, ...Object.entries(asset.until ?? {}).map(([what, day]): UpkeepRow => ({ asset: asset.name ?? asset.id, job: `${what} runs out`, state: state(day), day, by: 'date' }))];
  });
  const order = { overdue: 0, soon: 1, unknown: 2, later: 3 }, at = (row: { day?: string }) => row.day ?? '';
  return { rows: rows.sort((a, b) => order[a.state] - order[b.state] || at(a).localeCompare(at(b))), overdue: rows.filter((row) => row.state === 'overdue').length, soon: rows.filter((row) => row.state === 'soon').length };
}
/** How reliable something is over a time: hours between failures, hours to mend, the share of time it could work, and what stops it most. */
export function reliability(failures: ReadonlyArray<{ from: string; to?: string; why?: string }>, from: string, to: string, runsPerDay = 24) {
  const time = (at: string) => { const found = Date.parse(at.length === 10 ? `${at}T00:00:00Z` : /(?:Z|[+-]\d\d:?\d\d)$/.test(at) ? at : `${at}Z`); if (Number.isNaN(found)) throw new Error(`“${at}” is not a moment.`); return found; }, start = time(from), end = time(to), hour = 3_600_000;
  if (!(end > start)) throw new Error('The end must come after the start.'); if (!(runsPerDay > 0 && runsPerDay <= 24)) throw new Error('It runs more than 0 and at most 24 hours a day.');
  const share = runsPerDay / 24, inside = failures.map((one) => ({ ...one, a: Math.max(time(one.from), start), b: Math.min(one.to ? time(one.to) : end, end) })).filter((one) => one.b >= one.a && time(one.from) < end).sort((a, b) => a.a - b.a);
  // Two faults at once are one time of standing still.
  let down = 0, until = start; for (const one of inside) { down += Math.max(0, one.b - Math.max(one.a, until)); until = Math.max(until, one.b); }
  const total = (end - start) / hour * share, still = down / hour * share, begun = inside.filter((one) => time(one.from) >= start), mended = inside.filter((one) => one.to && time(one.to) <= end), causes = new Map<string, { times: number; hours: number }>();
  for (const one of inside) { const key = one.why ?? 'not said', row = causes.get(key) ?? { times: 0, hours: 0 }; row.times += 1; row.hours += (one.b - one.a) / hour * share; causes.set(key, row); }
  const between = begun.length ? (total - still) / begun.length : null, latest = begun.at(-1), round = (value: number) => Number(value.toFixed(1));
  return { hours: round(total), stoppedHours: round(still), available: Number(((total - still) / total * 100).toFixed(2)), failures: begun.length, hoursBetweenFailures: between === null ? null : round(between), hoursToMend: mended.length ? round(mended.reduce((sum, one) => sum + (time(one.to!) - time(one.from)) / hour * share, 0) / mended.length) : null, ...(between !== null && begun.length >= 3 ? { nextFailureAround: new Date((latest!.to ? time(latest!.to) : end) + between / share * hour).toISOString().slice(0, 10) } : {}), stillBroken: inside.filter((one) => !one.to).length, causes: [...causes].map(([why, row]) => ({ why, times: row.times, hours: round(row.hours) })).sort((a, b) => b.hours - a.hours) };
}
/** How well a machine was used (OEE): the time it ran, its speed and the good pieces, and what each loss cost. */
export function machineUse(run: { plannedMinutes: number; stops?: ReadonlyArray<{ why: string; minutes: number }>; secondsPerPiece: number; made: number; good: number }) {
  const stopped = (run.stops ?? []).reduce((sum, one) => sum + one.minutes, 0), ran = run.plannedMinutes - stopped;
  if (!(run.plannedMinutes > 0 && run.secondsPerPiece > 0) || ran < 0 || run.good > run.made || run.good < 0) throw new Error('Check the figures: stops cannot be longer than the planned time, nor good pieces more than those made.');
  const could = ran * 60 / run.secondsPerPiece, availability = ran / run.plannedMinutes, speed = could ? run.made / could : 0, quality = run.made ? run.good / run.made : 0, percent = (value: number) => Number((value * 100).toFixed(1));
  return { oee: percent(availability * speed * quality), availability: percent(availability), speed: percent(speed), quality: percent(quality), lostMinutes: { stops: stopped, slow: Number(Math.max(ran - run.made * run.secondsPerPiece / 60, 0).toFixed(1)), faulty: Number(((run.made - run.good) * run.secondsPerPiece / 60).toFixed(1)) }, stops: [...(run.stops ?? [])].sort((a, b) => b.minutes - a.minutes), ...(speed > 1 ? { note: 'It ran faster than the given time for a piece, so that time is probably wrong.' } : {}) };
}
