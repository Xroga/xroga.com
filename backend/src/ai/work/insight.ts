/**
 * What past records say about new ones: chances learned from won and lost deals, what customers answered, and groups that
 * behave alike over time. Counting only, no model of its own. Studied in Batch 7 (Odoo, Chatwoot, Frappe CRM, Plane); the
 * code is Xroga's own.
 */
import { dayNumber } from './dates.js';

type Row = Readonly<Record<string, unknown>>;
const text = (value: unknown) => (value === null || value === undefined || value === '' ? undefined : String(value).trim().toLowerCase());
/** Learns from finished deals how likely each open one is to be won, and says what speaks for and against it. */
export function learnChances(finished: ReadonlyArray<{ won: boolean; facts: Row }>, open: ReadonlyArray<{ id: string; facts: Row }>): { learnedFrom: number; open: Array<{ id: string; percent: number; why: Array<{ fact: string; value: string; weight: number }> }>; rightPercent?: number; alwaysSamePercent?: number; useful?: boolean; note?: string } {
  const won = finished.filter((one) => one.won).length, lost = finished.length - won;
  if (won < 5 || lost < 5) throw new Error(`Chances need at least 5 won and 5 lost deals to learn from; there are ${won} and ${lost}.`);
  const seen = new Map<string, { won: number; lost: number }>(), totals = new Map<string, { won: number; lost: number; kinds: number }>();
  for (const one of finished) for (const [name, value] of Object.entries(one.facts)) { const read = text(value); if (read === undefined) continue; const key = `${name}\u0000${read}`, side = one.won ? 'won' : 'lost'; let cell = seen.get(key), total = totals.get(name); if (!total) totals.set(name, total = { won: 0, lost: 0, kinds: 0 }); if (!cell) { seen.set(key, cell = { won: 0, lost: 0 }); total.kinds += 1; } cell[side] += 1; total[side] += 1; }
  // Counted from a prior of the whole and half a case for each value, so that something seen once does not decide.
  const chance = (facts: Row) => { let log = Math.log(won / lost); const why: Array<{ fact: string; value: string; weight: number }> = []; for (const [name, value] of Object.entries(facts)) { const read = text(value), total = totals.get(name), cell = read === undefined ? undefined : seen.get(`${name}\u0000${read}`); if (!total || !cell || total.kinds < 2) continue; const step = Math.log(((cell.won + 0.5) / (total.won + 0.5 * total.kinds)) / ((cell.lost + 0.5) / (total.lost + 0.5 * total.kinds))); log += step; why.push({ fact: name, value: String(value), weight: Number(step.toFixed(2)) }); } return { percent: Math.round(100 / (1 + Math.exp(-log))), why: why.filter((one) => Math.abs(one.weight) >= 0.1).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 5) }; };
  // Tried on finished deals it was not taught with, so that its worth is measured and not claimed.
  let right = 0, tested = 0;
  if (finished.length >= 30 && finished.length <= 3_000) for (let part = 0; part < 5; part += 1) { const learn = finished.filter((_, index) => index % 5 !== part), test = finished.filter((_, index) => index % 5 === part); if (learn.filter((one) => one.won).length < 5 || learn.filter((one) => !one.won).length < 5) continue; const told = learnQuick(learn, test.map((one) => one.facts)); test.forEach((one, index) => { tested += 1; if ((told[index]! >= 50) === one.won) right += 1; }); }
  const guess = Math.max(won, lost) / finished.length * 100;
  return { learnedFrom: finished.length, open: open.map((one) => ({ id: one.id, ...chance(one.facts) })).sort((a, b) => b.percent - a.percent), ...(tested ? { rightPercent: Math.round(right / tested * 100), alwaysSamePercent: Math.round(guess), useful: right / tested * 100 > guess + 2 } : { note: 'Too few finished deals to test how often this is right.' }) };
}
function learnQuick(learn: ReadonlyArray<{ won: boolean; facts: Row }>, ask: readonly Row[]): number[] {
  const won = learn.filter((one) => one.won).length, lost = learn.length - won, seen = new Map<string, [number, number]>(), totals = new Map<string, [number, number, number]>();
  for (const one of learn) for (const [name, value] of Object.entries(one.facts)) { const read = text(value); if (read === undefined) continue; const key = `${name}\u0000${read}`, total = totals.get(name) ?? [0, 0, 0]; let cell = seen.get(key); if (!cell) { seen.set(key, cell = [0, 0]); total[2] += 1; } cell[one.won ? 0 : 1] += 1; total[one.won ? 0 : 1] += 1; totals.set(name, total); }
  return ask.map((facts) => { let log = Math.log(won / lost); for (const [name, value] of Object.entries(facts)) { const read = text(value), total = totals.get(name), cell = read === undefined ? undefined : seen.get(`${name}\u0000${read}`); if (total && cell && total[2] > 1) log += Math.log(((cell[0] + 0.5) / (total[0] + 0.5 * total[2])) / ((cell[1] + 0.5) / (total[1] + 0.5 * total[2]))); } return 100 / (1 + Math.exp(-log)); });
}

/** Survey results: how many are content, the recommendation score, and how sure that is with this many answers. */
export function surveyResult(answers: ReadonlyArray<{ score: number; group?: string }>, kind: 'csat' | 'nps' | 'ces' = 'csat', asked?: number) {
  const top = kind === 'nps' ? 10 : kind === 'ces' ? 7 : 5, least = kind === 'nps' ? 0 : 1, good = kind === 'nps' ? 9 : kind === 'ces' ? 5 : 4;
  const read = (list: typeof answers) => {
    const valid = list.filter((one) => Number.isInteger(one.score) && one.score >= least && one.score <= top), count = valid.length, happy = valid.filter((one) => one.score >= good).length, unhappy = kind === 'nps' ? valid.filter((one) => one.score <= 6).length : 0;
    if (!count) return { answers: 0, score: null, notCounted: list.length };
    const p = happy / count, q = unhappy / count, margin = 1.96 * Math.sqrt((kind === 'nps' ? p + q - (p - q) ** 2 : p * (1 - p)) / count) * 100;
    return { answers: count, score: Math.round((p - q) * 100), average: Number((valid.reduce((sum, one) => sum + one.score, 0) / count).toFixed(2)), giveOrTake: Math.round(margin), ...(count < 30 ? { careful: 'Fewer than 30 answers: treat this as a hint.' } : {}), ...(list.length > count ? { notCounted: list.length - count } : {}) };
  };
  const groups = [...new Set(answers.map((one) => one.group).filter((one): one is string => Boolean(one)))];
  return { kind, ...read(answers), ...(asked ? { answeredPercent: Math.round(answers.length / asked * 100) } : {}), ...(groups.length > 1 ? { groups: groups.map((group) => ({ group, ...read(answers.filter((one) => one.group === group)) })).sort((a, b) => (b.score ?? -101) - (a.score ?? -101)) } : {}), spread: Array.from({ length: top - least + 1 }, (_, index) => ({ score: least + index, count: answers.filter((one) => one.score === least + index).length })) };
}
/** Of those who started in a month, how many came back in each month after. */
export function cohorts(events: ReadonlyArray<{ id: string; day: string }>, most = 12) {
  const first = new Map<string, number>(), months = new Map<string, Set<number>>(), at = (day: string) => { dayNumber(day); return Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1; };
  for (const one of events) { const month = at(one.day); first.set(one.id, Math.min(first.get(one.id) ?? Infinity, month)); let seen = months.get(one.id); if (!seen) months.set(one.id, seen = new Set()); seen.add(month); }
  const last = Math.max(...events.map((one) => at(one.day))), starts = [...new Set(first.values())].sort((a, b) => a - b);
  return starts.map((start) => { const people = [...first].filter(([, month]) => month === start).map(([id]) => id); return { month: `${Math.floor(start / 12)}-${String(start % 12 + 1).padStart(2, '0')}`, people: people.length, back: Array.from({ length: Math.min(last - start, most) }, (_, index) => Math.round(people.filter((id) => months.get(id)!.has(start + index + 1)).length / people.length * 100)) }; });
}
/** Buyers sorted by how lately, how often and how much they buy. */
export function buyerGroups(orders: ReadonlyArray<{ buyer: string; day: string; amount: number }>, today: string) {
  const all = new Map<string, { last: number; times: number; amount: number }>();
  for (const one of orders) { const found = all.get(one.buyer) ?? { last: -Infinity, times: 0, amount: 0 }; found.last = Math.max(found.last, dayNumber(one.day)); found.times += 1; found.amount += one.amount; all.set(one.buyer, found); }
  const list = [...all].map(([buyer, one]) => ({ buyer, daysAgo: dayNumber(today) - one.last, times: one.times, amount: Number(one.amount.toFixed(2)) })), rank = (values: number[], value: number, up: boolean) => { const below = values.filter((one) => (up ? one < value : one > value)).length, equal = values.filter((one) => one === value).length; return Math.min(5, Math.floor((below + (equal - 1) / 2) / values.length * 5) + 1); };
  const recent = list.map((one) => one.daysAgo), often = list.map((one) => one.times), much = list.map((one) => one.amount);
  return list.map((one) => { const r = rank(recent, one.daysAgo, false), f = rank(often, one.times, true), m = rank(much, one.amount, true); return { ...one, group: r >= 4 && f >= 4 ? 'best' : r >= 4 && one.times === 1 ? 'new' : r <= 2 && (f >= 4 || m >= 4) ? 'win back' : r <= 2 ? 'asleep' : f >= 4 || m >= 4 ? 'loyal' : 'usual' }; }).sort((a, b) => b.amount - a.amount);
}
