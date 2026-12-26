/**
 * Goals, points, levels, badges, streaks and rankings that nobody can earn twice. Studied in Batch 7 (Odoo, Kolibri,
 * Vendure); the code is Xroga's own.
 */
import { addDays, daysBetween, inZone, moment } from './dates.js';

export interface Deed { id: string; person: string; at: string; kind: string; points?: number }
export interface Badge { id: string; /** So many deeds of a kind, so many points in all, or so many days in a row. */ kind?: string; times?: number; points?: number; days?: number; /** Only within the last so many days. */ within?: number }
/** Works out everything from the list of deeds, so a level or badge can always be explained and a deed that is sent twice counts once. */
export function rewards(deeds: readonly Deed[], rules: { levels?: ReadonlyArray<{ name: string; from: number }>; badges?: readonly Badge[]; today: string; zone?: string; from?: string; to?: string; freeDays?: number }) {
  const zone = rules.zone ?? 'UTC', once = new Map<string, Deed & { day: string }>();
  for (const deed of deeds) if (!once.has(deed.id)) once.set(deed.id, { ...deed, day: deed.at.length === 10 ? deed.at : inZone(moment(deed.at, zone), zone).day });
  const all = [...once.values()].filter((deed) => deed.day <= rules.today).sort((a, b) => a.day.localeCompare(b.day)), levels = [...(rules.levels ?? [])].sort((a, b) => a.from - b.from), gap = (rules.freeDays ?? 0) + 1;
  const people = [...new Set(all.map((deed) => deed.person))].map((person) => {
    const mine = all.filter((deed) => deed.person === person), days = [...new Set(mine.map((deed) => deed.day))], points = mine.reduce((sum, deed) => sum + (deed.points ?? 0), 0);
    let run = 0, longest = 0; const runs = days.map((day, index) => { run = index && daysBetween(days[index - 1]!, day) <= gap ? run + 1 : 1; longest = Math.max(longest, run); return { day, run }; });
    // A streak lives until the day after the last one is over, so today not done yet does not break it.
    const last = days.at(-1), alive = last !== undefined && daysBetween(last, rules.today) <= gap, streak = alive ? runs.at(-1)!.run : 0;
    const badges = (rules.badges ?? []).flatMap((badge) => {
      if (badge.times === undefined && badge.points === undefined && badge.days === undefined) throw new Error(`The badge “${badge.id}” does not say how it is earned.`);
      const fit = mine.filter((deed) => !badge.kind || deed.kind === badge.kind);
      for (const [index, deed] of fit.entries()) { const seen = fit.slice(0, index + 1).filter((one) => badge.within === undefined || one.day > addDays(deed.day, -badge.within)); if ((badge.times === undefined || seen.length >= badge.times) && (badge.points === undefined || seen.reduce((sum, one) => sum + (one.points ?? 0), 0) >= badge.points) && (badge.days === undefined || runs.some((one) => one.day <= deed.day && one.run >= badge.days!))) return [{ id: badge.id, since: deed.day }]; }
      return [];
    });
    const level = levels.filter((one) => points >= one.from).at(-1), next = levels.find((one) => one.from > points), period = mine.filter((deed) => (!rules.from || deed.day >= rules.from) && (!rules.to || deed.day <= rules.to)).reduce((sum, deed) => sum + (deed.points ?? 0), 0);
    return { person, points, periodPoints: period, ...(level ? { level: level.name } : {}), ...(next ? { nextLevel: next.name, toNext: next.from - points } : {}), streak, longestStreak: longest, ...(alive && last !== rules.today ? { streakEndsAfter: addDays(last!, gap) } : {}), badges };
  });
  const ranked = [...people].sort((a, b) => b.periodPoints - a.periodPoints || a.person.localeCompare(b.person)), places = ranked.map((one) => ranked.findIndex((other) => other.periodPoints === one.periodPoints) + 1);
  return { people: ranked.map((one, index) => ({ place: places[index]!, ...one })) };
}
export interface GoalState { state: 'reached' | 'missed' | 'not begun' | 'on track' | 'behind'; daysLeft: number; percent?: number; plannedPercent?: number; left?: number; room?: number; perDay?: number; atThisPace?: number }
/** Where a goal stands: how much is reached, whether it keeps pace with the days, and what each day still needs. For a goal of staying below something, use lower. */
export function goalState(goal: { target: number; now: number; start?: number; from: string; to: string; lower?: boolean }, today: string): GoalState {
  const start = goal.start ?? 0, days = daysBetween(goal.from, goal.to) + 1; if (days < 1) throw new Error('A goal cannot end before it begins.');
  const passed = Math.min(Math.max(daysBetween(goal.from, today) + 1, 0), days), over = today > goal.to, left = Math.max(daysBetween(today, goal.to), 0);
  if (goal.lower) { const reached = goal.now <= goal.target; return { state: !reached ? 'missed' as const : over ? 'reached' as const : 'on track' as const, room: Number((goal.target - goal.now).toFixed(6)), daysLeft: left, ...(passed && !over ? { atThisPace: Number(((goal.now - start) / passed * days + start).toPrecision(6)) } : {}) }; }
  if (goal.target === start) throw new Error('The target is where it began.');
  const share = (goal.now - start) / (goal.target - start), planned = passed / days, state = share >= 1 ? 'reached' as const : over ? 'missed' as const : today < goal.from ? 'not begun' as const : share >= planned ? 'on track' as const : 'behind' as const;
  return { state, percent: Number((Math.max(share, 0) * 100).toFixed(1)), plannedPercent: Number((planned * 100).toFixed(1)), left: Number(Math.max(share < 1 ? Math.abs(goal.target - goal.now) : 0, 0).toFixed(6)), daysLeft: left, ...(share < 1 && left ? { perDay: Number(((goal.target - goal.now) / left).toPrecision(6)) } : {}), ...(passed && !over && share < 1 ? { atThisPace: Number((start + (goal.now - start) / passed * days).toPrecision(6)) } : {}) };
}
