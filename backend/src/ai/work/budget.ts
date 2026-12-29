/**
 * Money that is planned, late, or in another currency: budgets against what was spent, reminders for unpaid invoices,
 * open amounts valued at today's rate, part-months of a subscription, results by branch or project. Studied in Batch 7
 * (ERPNext, Bigcapital, OpenProject, Akaunting); the code is Xroga's own.
 */
import { addMonths, dayNumber, daysBetween, monthEnd } from './dates.js';
import { fromMinor, roundWhole, shareOut, toMinor } from './money.js';

export interface BudgetLine { account: string; amount: number; project?: string; months?: readonly number[] }
/** Spreads each budget over its months and compares it with what was spent and what is promised but not yet billed. */
export function budgetReport(budget: { from: string; months?: number; lines: readonly BudgetLine[]; warnAt?: number; currency?: string }, spent: ReadonlyArray<{ account: string; date: string; amount: number; project?: string; promised?: boolean }>, today: string) {
  const count = budget.months ?? 12, currency = budget.currency, starts = Array.from({ length: count }, (_, index) => addMonths(budget.from, index)), end = addMonths(budget.from, count), warnAt = budget.warnAt ?? 90;
  if (dayNumber(end) <= dayNumber(budget.from)) throw new Error('A budget needs at least one month.');
  const lines = budget.lines.map((line) => {
    if (line.months && line.months.length !== count) throw new Error(`${line.account}: ${line.months.length} parts are given for ${count} months.`);
    const parts = shareOut(toMinor(line.amount, currency), line.months ?? Array(count).fill(1) as number[]);
    const mine = spent.filter((one) => one.account === line.account && (line.project === undefined || one.project === line.project) && dayNumber(one.date) >= dayNumber(budget.from) && dayNumber(one.date) < dayNumber(end));
    const total = (list: typeof mine) => list.reduce((sum, one) => sum + toMinor(one.amount, currency), 0), used = total(mine.filter((one) => !one.promised && dayNumber(one.date) <= dayNumber(today))), promised = total(mine.filter((one) => one.promised));
    const passed = starts.filter((start) => dayNumber(start) <= dayNumber(today)).length, soFar = parts.slice(0, passed).reduce((a, b) => a + b, 0), all = toMinor(line.amount, currency), share = all ? (used + promised) / all * 100 : used + promised ? Infinity : 0;
    // The pace so far, carried on to the end. A few days say little, so nothing is guessed in the first tenth.
    const gone = Math.min(daysBetween(budget.from, today) + 1, daysBetween(budget.from, end)) / daysBetween(budget.from, end);
    return { account: line.account, ...(line.project ? { project: line.project } : {}), budget: line.amount, spent: fromMinor(used, currency), promised: fromMinor(promised, currency), left: fromMinor(all - used - promised, currency), planned: fromMinor(soFar, currency), ahead: fromMinor(used - soFar, currency), usedPercent: Number.isFinite(share) ? Number(share.toFixed(1)) : null, state: used + promised > all ? 'over' as const : share >= warnAt ? 'near' as const : 'fine' as const, ...(gone >= 0.1 && gone <= 1 ? { atThisPace: fromMinor(roundWhole(used / gone), currency) } : {}) };
  });
  const without = spent.filter((one) => dayNumber(one.date) >= dayNumber(budget.from) && dayNumber(one.date) < dayNumber(end) && !budget.lines.some((line) => line.account === one.account && (line.project === undefined || line.project === one.project)));
  return { lines, withoutBudget: [...new Set(without.map((one) => one.account))].map((account) => ({ account, amount: fromMinor(without.filter((one) => one.account === account).reduce((sum, one) => sum + toMinor(one.amount, currency), 0), currency) })) };
}

export interface ReminderLevel { after: number; fee?: number; yearlyInterest?: number; name?: string }
/** What to remind each buyer of today: one level at a time, with a fee and simple interest for the days it is late. It writes; it sends nothing. */
export function reminders(items: ReadonlyArray<{ id: string; party: string; due: string; left: number; sent?: number; lastSent?: string; hold?: boolean }>, levels: readonly ReminderLevel[], today: string, options: { pause?: number; currency?: string } = {}) {
  const steps = [...levels].sort((a, b) => a.after - b.after), currency = options.currency, pause = options.pause ?? 7;
  if (!steps.length) throw new Error('Give at least one level, such as { after: 7 }.');
  const out = items.flatMap((item) => {
    const late = daysBetween(item.due, today), left = toMinor(item.left, currency), sent = item.sent ?? 0;
    if (late <= 0 || left <= 0 || item.hold) return [];
    const step = steps[Math.min(sent, steps.length - 1)]!;
    if (late < step.after || (item.lastSent && daysBetween(item.lastSent, today) < pause)) return [];
    const interest = roundWhole(left * (step.yearlyInterest ?? 0) / 100 * late / 365), fee = toMinor(step.fee ?? 0, currency);
    return [{ id: item.id, party: item.party, level: Math.min(sent + 1, steps.length), ...(step.name ? { name: step.name } : {}), last: sent + 1 >= steps.length, daysLate: late, left: item.left, interest: fromMinor(interest, currency), fee: fromMinor(fee, currency), total: fromMinor(left + interest + fee, currency) }];
  });
  const parties = [...new Set(out.map((one) => one.party))].map((party) => { const mine = out.filter((one) => one.party === party); return { party, invoices: mine.map((one) => one.id), total: fromMinor(mine.reduce((sum, one) => sum + toMinor(one.total, currency), 0), currency) }; });
  return { reminders: out, parties, onHold: items.filter((item) => item.hold && daysBetween(item.due, today) > 0).map((item) => item.id) };
}

/** Values open amounts in other currencies at the rate of a day and says what was gained or lost, with the entry to post. A `rate` is how much of your own currency one unit is worth. */
export function revalue(items: ReadonlyArray<{ account: string; currency: string; amount: number; bookedAt: number }>, rates: Readonly<Record<string, number>>, own = 'USD') {
  const lines = items.map((item) => {
    const code = item.currency.toUpperCase(), rate = code === own.toUpperCase() ? 1 : rates[code] ?? rates[item.currency];
    if (!(rate! > 0)) throw new Error(`The rate for ${code} is missing.`);
    const now = toMinor(fromMinor(toMinor(item.amount, code), code) * rate!, own), before = toMinor(item.bookedAt, own);
    return { account: item.account, currency: code, amount: item.amount, rate: rate!, before: item.bookedAt, now: fromMinor(now, own), change: fromMinor(now - before, own) };
  });
  const change = lines.reduce((sum, line) => sum + toMinor(line.change, own), 0);
  return { lines, change: fromMinor(change, own), entry: [...lines.filter((line) => line.change).map((line) => ({ account: line.account, ...(line.change > 0 ? { debit: line.change } : { credit: -line.change }) })), ...(change ? [{ account: change > 0 ? 'exchange gain' : 'exchange loss', ...(change > 0 ? { credit: fromMinor(change, own) } : { debit: fromMinor(-change, own) }) }] : [])] };
}

/** Changing a subscription in the middle of its month: what is given back for the days left and what the new one costs for them. */
export function changeSubscription(old: { price: number; quantity?: number }, next: { price: number; quantity?: number }, period: { from: string; to: string }, on: string, currency = 'USD') {
  const days = daysBetween(period.from, period.to), left = daysBetween(on, period.to);
  if (days <= 0 || left < 0 || left > days) throw new Error('The day of the change must lie inside the period; “to” is the first day of the next one.');
  const part = (plan: { price: number; quantity?: number }) => roundWhole(toMinor(plan.price, currency) * (plan.quantity ?? 1) * left / days), credit = part(old), charge = part(next);
  return { daysLeft: left, days, credit: fromMinor(credit, currency), charge: fromMinor(charge, currency), payNow: fromMinor(Math.max(charge - credit, 0), currency), keepAsCredit: fromMinor(Math.max(credit - charge, 0), currency), nextFull: fromMinor(toMinor(next.price, currency) * (next.quantity ?? 1), currency) };
}
/** Monthly recurring income and how it moved from one month to the next. Subscribers are compared by id. */
export function recurringIncome(before: ReadonlyArray<{ id: string; monthly: number }>, after: ReadonlyArray<{ id: string; monthly: number }>, currency = 'USD') {
  const map = (list: typeof before) => { const out = new Map<string, number>(); for (const one of list) out.set(one.id, (out.get(one.id) ?? 0) + toMinor(one.monthly, currency)); return out; }, was = map(before), now = map(after);
  let fresh = 0, more = 0, less = 0, lost = 0, gone = 0;
  for (const [id, amount] of now) { const old = was.get(id) ?? 0; if (!old) fresh += amount; else if (amount > old) more += amount - old; else less += old - amount; }
  for (const [id, amount] of was) if (amount && !now.get(id)) { if (!now.has(id)) lost += amount; gone += 1; }
  // Someone listed with nothing is a loss, not a smaller plan.
  for (const [id, amount] of was) if (amount && now.get(id) === 0) { less -= amount; lost += amount; }
  const start = [...was.values()].reduce((a, b) => a + b, 0), end = [...now.values()].reduce((a, b) => a + b, 0), big = (amount: number) => fromMinor(amount, currency), paying = [...was.values()].filter(Boolean).length;
  return { start: big(start), new: big(fresh), more: big(more), less: big(less), lost: big(lost), end: big(end), yearly: big(end * 12), kept: start ? Number(((start - less - lost + more) / start * 100).toFixed(1)) : null, customersLost: paying ? Number((gone / paying * 100).toFixed(1)) : null };
}

/** Income and costs by branch, project or anything else an entry line is marked with. What has no mark is shown, not hidden. */
export function byMark(lines: ReadonlyArray<{ account: string; kind: 'income' | 'expense'; amount: number; mark?: string }>, shared?: Readonly<Record<string, number>>, currency = 'USD') {
  const out = new Map<string, { income: number; cost: number }>(), at = (mark: string) => { let found = out.get(mark); if (!found) out.set(mark, found = { income: 0, cost: 0 }); return found; };
  for (const line of lines) {
    const amount = toMinor(line.amount, currency), side = line.kind === 'income' ? 'income' as const : 'cost' as const;
    if (line.mark || !shared) at(line.mark ?? '(none)')[side] += amount;
    else shareOut(amount, Object.values(shared)).forEach((part, index) => { at(Object.keys(shared)[index]!)[side] += part; });
  }
  return [...out].map(([mark, { income, cost }]) => ({ mark, income: fromMinor(income, currency), cost: fromMinor(cost, currency), result: fromMinor(income - cost, currency), margin: income ? Number(((income - cost) / income * 100).toFixed(1)) : null })).sort((a, b) => b.result - a.result);
}
/** Whether an order may go out: what is owed, what is ordered and what is late, against the limit agreed. */
export function creditCheck(buyer: { limit: number; owed: number; ordered?: number; oldestDue?: string; mostDaysLate?: number }, order: number, today: string, currency = 'USD') {
  const used = toMinor(buyer.owed, currency) + toMinor(buyer.ordered ?? 0, currency), after = used + toMinor(order, currency), limit = toMinor(buyer.limit, currency), late = buyer.oldestDue ? Math.max(daysBetween(buyer.oldestDue, today), 0) : 0, why = [...(after > limit ? [`It goes ${fromMinor(after - limit, currency)} over the limit.`] : []), ...(buyer.mostDaysLate !== undefined && late > buyer.mostDaysLate ? [`An invoice is ${late} days late.`] : [])];
  return { ok: !why.length, why, free: fromMinor(Math.max(limit - used, 0), currency) };
}
/** Whole months of a cost paid ahead or income received early, one amount for the end of each month. */
export function spreadOver(amount: number, from: string, to: string, currency = 'USD') {
  const days: Array<{ month: string; days: number }> = [];
  if (daysBetween(from, to) < 0) throw new Error('It ends before it starts.');
  for (let at = from; dayNumber(at) <= dayNumber(to);) { const end = dayNumber(monthEnd(at)) < dayNumber(to) ? monthEnd(at) : to; days.push({ month: monthEnd(at), days: daysBetween(at, end) + 1 }); at = addMonths(`${at.slice(0, 7)}-01`, 1); }
  return shareOut(toMinor(amount, currency), days.map((one) => one.days)).map((part, index) => ({ date: days[index]!.month, amount: fromMinor(part, currency) }));
}
