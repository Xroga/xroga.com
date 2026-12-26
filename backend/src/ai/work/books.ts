/**
 * Invoices, accounts and money owed. An entry balances or is refused, a posted entry is never changed but taken back by
 * a second one, and a closed period stays closed. Amounts go in and come out as ordinary numbers and are counted in
 * whole cents. The rules were studied in Batch 7 (ERPNext, Odoo, Akaunting, Bigcapital); the code is Xroga's own.
 */
import { addDays, addMonths, daysBetween, dayNumber, monthEnd, repeatDays } from './dates.js';
import { currencyDigits, fromMinor, roundWhole, shareOut, toMinor } from './money.js';

export type TaxKind = 'added' | 'included' | 'fixed' | 'compound' | 'withheld';
export interface Tax { name: string; rate: number; kind?: TaxKind }
export interface InvoiceLine { name: string; quantity?: number; price: number | string; discount?: number; discountPercent?: number; taxes?: readonly Tax[]; noDiscount?: boolean }
export interface Invoice { currency?: string; lines: readonly InvoiceLine[]; discount?: number; discountPercent?: number; taxes?: readonly Tax[]; rounding?: 'line' | 'total'; paid?: number }
export interface InvoiceTotals {
  currency: string; lines: Array<{ name: string; quantity: number; price: number; discount: number; net: number; tax: number; total: number }>;
  net: number; discount: number; taxes: Array<{ name: string; rate: number; on: number; amount: number }>; tax: number; withheld: number; total: number; due: number;
}

/**
 * What an invoice comes to. `included` tax is already in the price, `fixed` is an amount for each piece, `compound` is
 * charged on the price with the other taxes, `withheld` is kept back by the buyer. A discount on the whole invoice is
 * shared over its lines before tax. rounding 'total' rounds each tax once for the invoice, as some countries ask.
 */
export function invoiceTotals(invoice: Invoice): InvoiceTotals {
  const currency = (invoice.currency ?? 'USD').toUpperCase(), scale = 10 ** currencyDigits(currency), money = (minor: number) => fromMinor(minor, currency);
  if (!invoice.lines?.length) throw new Error('An invoice needs at least one line.');
  const percent = (value: number | undefined, what: string) => { const found = value ?? 0; if (!(found >= 0 && found <= 100)) throw new Error(`${what} must be from 0 to 100 percent.`); return found; };
  const start = invoice.lines.map((line) => {
    const quantity = line.quantity ?? 1, price = Number(line.price);
    if (!Number.isFinite(quantity) || !Number.isFinite(price)) throw new Error(`“${line.name}” needs a quantity and a price that are numbers.`);
    const full = roundWhole(quantity * price * scale);
    const off = roundWhole(full * percent(line.discountPercent, 'A discount') / 100) + (line.discount ? toMinor(line.discount, currency) : 0);
    if (Math.abs(off) > Math.abs(full)) throw new Error(`The discount on “${line.name}” is more than its price.`);
    return { line, quantity, price, off, left: full - off };
  });
  const base = start.map((one) => (one.line.noDiscount || one.left < 0 ? 0 : one.left)), whole = base.reduce((a, b) => a + b, 0);
  const extra = roundWhole(whole * percent(invoice.discountPercent, 'A discount') / 100) + (invoice.discount ? toMinor(invoice.discount, currency) : 0);
  if (extra > whole) throw new Error('The discount is more than the invoice.');
  const shares = whole ? shareOut(extra, base) : base.map(() => 0);
  const byTax = new Map<string, { tax: Tax; on: number; exact: number; rounded: number; parts: Array<{ line: number; exact: number }> }>();
  const lines = start.map((one, index) => {
    const amount = one.left - shares[index]!, taxes = one.line.taxes ?? invoice.taxes ?? [];
    for (const tax of taxes) if (!tax?.name || !Number.isFinite(tax.rate)) throw new Error('A tax needs a name and a rate.');
    const of = (...kinds: TaxKind[]) => taxes.filter((tax) => kinds.includes(tax.kind ?? 'added'));
    // Every included tax is in the price at once, so they are taken out together and not one after the other.
    const inside = of('included').reduce((sum, tax) => sum + tax.rate, 0), exactNet = amount / (1 + inside / 100);
    const found: Array<[Tax, number]> = of('included').map((tax) => [tax, exactNet * tax.rate / 100]);
    const net = inside ? amount - found.reduce((sum, [, value]) => sum + roundWhole(value), 0) : amount;
    for (const tax of of('fixed')) found.push([tax, tax.rate * scale * one.quantity]);
    for (const tax of of('added')) found.push([tax, net * tax.rate / 100]);
    const before = net + found.reduce((sum, [, value]) => sum + value, 0);
    for (const tax of of('compound')) found.push([tax, before * tax.rate / 100]);
    for (const tax of of('withheld')) found.push([tax, -net * tax.rate / 100]);
    for (const [tax, exact] of found) {
      const key = `${tax.kind ?? 'added'}|${tax.name}|${tax.rate}`, held = byTax.get(key) ?? { tax, on: 0, exact: 0, rounded: 0, parts: [] };
      held.on += net; held.exact += exact; held.rounded += roundWhole(exact); held.parts.push({ line: index, exact }); byTax.set(key, held);
    }
    return { name: one.line.name, quantity: one.quantity, price: one.price, discount: one.off + shares[index]!, net, tax: 0 };
  });
  let withheld = 0, tax = 0;
  const taxes = [...byTax.values()].map((held) => {
    // An included tax is fixed by the price, so it is always rounded with its line.
    const amount = invoice.rounding === 'total' && held.tax.kind !== 'included' ? roundWhole(held.exact) : held.rounded;
    const parts = amount === held.rounded ? held.parts.map((part) => roundWhole(part.exact)) : shareOut(amount, held.parts.map((part) => Math.abs(part.exact)));
    if (held.tax.kind === 'withheld') withheld -= amount;
    else { tax += amount; held.parts.forEach((part, index) => { lines[part.line]!.tax += parts[index]!; }); }
    return { name: held.tax.name, rate: held.tax.rate, on: money(held.on), amount: money(amount) };
  });
  const net = lines.reduce((sum, line) => sum + line.net, 0), total = net + tax;
  return {
    currency, taxes, net: money(net), discount: money(lines.reduce((sum, line) => sum + line.discount, 0)), tax: money(tax), withheld: money(withheld), total: money(total),
    due: money(total - withheld - (invoice.paid ? toMinor(invoice.paid, currency) : 0)),
    lines: lines.map((line) => ({ ...line, discount: money(line.discount), net: money(line.net), tax: money(line.tax), total: money(line.net + line.tax) })),
  };
}

export interface Term { percent?: number; amount?: number; days?: number; after?: 'invoice' | 'month-end' | 'next-month-end'; onDay?: number }
/** When each part of an invoice is due. The last part is always what is left, so the parts add up to the total. */
export function paymentPlan(total: number, date: string, terms: readonly Term[] = [{ days: 30 }], currency = 'USD', early?: { percent: number; days: number }): { parts: Array<{ due: string; amount: number }>; early?: { until: string; pay: number } } {
  const whole = toMinor(total, currency);
  let left = whole;
  const parts = (terms.length ? terms : [{ days: 0 }]).map((term, index, all) => {
    const from = term.after === 'month-end' ? monthEnd(date) : term.after === 'next-month-end' ? monthEnd(addMonths(`${date.slice(0, 8)}01`, 1)) : date;
    let due = addDays(from, term.days ?? 0);
    if (term.onDay) { const same = `${due.slice(0, 8)}01`; const at = addMonths(same, 0, term.onDay); due = at >= due ? at : addMonths(same, 1, term.onDay); }
    const amount = index === all.length - 1 ? left : term.amount !== undefined ? toMinor(term.amount, currency) : roundWhole(whole * (term.percent ?? 0) / 100);
    left -= amount;
    if ((whole >= 0 && left < 0) || (whole < 0 && left > 0)) throw new Error('The parts come to more than the invoice.');
    return { due, amount: fromMinor(amount, currency) };
  });
  return { parts, ...(early ? { early: { until: addDays(date, early.days), pay: fromMinor(whole - roundWhole(whole * early.percent / 100), currency) } } : {}) };
}

/** The next number in a series such as INV-{YYYY}-{0000}. It starts at 1 again when a date part of the pattern changes. */
export function nextNumber(pattern: string, date: string, used: readonly string[]): string {
  const dated = pattern.replace('{YYYY}', date.slice(0, 4)).replace('{YY}', date.slice(2, 4)).replace('{MM}', date.slice(5, 7));
  const place = /\{(0+)\}/.exec(dated);
  if (!place) throw new Error('The pattern needs a counter such as {0000}.');
  const head = dated.slice(0, place.index), tail = dated.slice(place.index + place[0].length);
  const most = used.reduce((top, one) => { const body = one.startsWith(head) && one.endsWith(tail) ? one.slice(head.length, one.length - tail.length) : ''; return /^\d+$/.test(body) ? Math.max(top, Number(body)) : top; }, 0);
  return head + String(most + 1).padStart(place[1]!.length, '0') + tail;
}
/** The dates a standing invoice, rent or subscription falls on. The 31st becomes the last day of a short month and comes back after it. */
export const billingDates = repeatDays;

export type AccountKind = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export interface Account { code: string; name: string; kind: AccountKind; cash?: boolean }
/** `mark` is a branch, project or anything else to report by. `foreign` is an amount in another currency, below zero for a credit; `rate` is what one unit is worth in the currency of the books. */
export interface EntryLine { account: string; debit?: number; credit?: number; party?: string; mark?: string; foreign?: { currency: string; amount: number; rate: number } }
export interface Entry { id: string; date: string; note?: string; lines: readonly EntryLine[]; undoes?: string }
interface Kept { id: string; date: string; note: string; undoes?: string; lines: Array<{ account: string; amount: number; party?: string; mark?: string; foreign?: { currency: string; amount: number; rate: number } }> }

/** createBooks({ currency, accounts, entries, closedUntil }): a double entry ledger. Keep what books.entries() gives and hand it back to open them again. */
export function createBooks(setup: { currency?: string; accounts: readonly Account[]; entries?: readonly Entry[]; closedUntil?: string }) {
  const currency = (setup.currency ?? 'USD').toUpperCase(), money = (minor: number) => fromMinor(minor, currency);
  const accounts = new Map(setup.accounts.map((account) => [account.code, account]));
  if (accounts.size !== setup.accounts.length) throw new Error('Two accounts have the same code.');
  const kept: Kept[] = [], byId = new Map<string, Kept>();
  let closed = setup.closedUntil;
  const same = (a: Kept, b: Kept) => a.date === b.date && JSON.stringify(a.lines) === JSON.stringify(b.lines);
  const extra = (line: EntryLine) => ({ ...(line.party ? { party: line.party } : {}), ...(line.mark ? { mark: line.mark } : {}), ...(line.foreign ? { foreign: { currency: line.foreign.currency.toUpperCase(), amount: line.foreign.amount, rate: line.foreign.rate } } : {}) });
  const read = (entry: Entry): Kept => {
    dayNumber(entry.date);
    const lines = entry.lines.map((line) => {
      if (!accounts.has(line.account)) throw new Error(`There is no account “${line.account}”.`);
      const other = line.foreign;
      if (other && !(other.rate > 0)) throw new Error(`The rate for ${other.currency} is missing.`);
      if (other && line.debit === undefined && line.credit === undefined) { const own = toMinor(fromMinor(toMinor(other.amount, other.currency), other.currency) * other.rate, currency); return { account: line.account, amount: own, ...extra(line) }; }
      const debit = toMinor(line.debit ?? 0, currency), credit = toMinor(line.credit ?? 0, currency);
      if (debit < 0 || credit < 0 || (debit && credit)) throw new Error('A line has either a debit or a credit, and neither is below zero.');
      return { account: line.account, amount: debit - credit, ...extra(line) };
    }).filter((line) => line.amount);
    let off = lines.reduce((sum, line) => sum + line.amount, 0);
    // Rates leave a cent or so over; the largest foreign line takes it. Anything more is a mistake and is refused.
    const turned = lines.filter((line) => line.foreign).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    if (off && Math.abs(off) <= turned.length) { turned[0]!.amount -= off; off = 0; }
    if (lines.length < 2) throw new Error(`Entry ${entry.id} needs two lines or more with an amount.`);
    if (off) throw new Error(`Entry ${entry.id} does not balance: debits and credits differ by ${money(Math.abs(off))} ${currency}.`);
    return { id: entry.id, date: entry.date, note: entry.note ?? '', lines, ...(entry.undoes ? { undoes: entry.undoes } : {}) };
  };
  const add = (entry: Entry, opening = false): Kept => {
    if (!entry.id) throw new Error('An entry needs an id, so sending it twice counts it once.');
    const one = read(entry), before = byId.get(entry.id);
    if (before) { if (same(before, one)) return before; throw new Error(`Entry ${entry.id} is already in the books with other figures. Take it back and post a new one.`); }
    if (!opening && closed && one.date <= closed) throw new Error(`The books are closed up to ${closed}.`);
    kept.push(one); byId.set(one.id, one);
    return one;
  };
  setup.entries?.forEach((entry) => add(entry, true));
  const sums = (from?: string, to?: string) => {
    const out = new Map<string, { debit: number; credit: number }>();
    for (const entry of kept) if ((!from || entry.date >= from) && (!to || entry.date <= to)) for (const line of entry.lines) {
      const at = out.get(line.account) ?? { debit: 0, credit: 0 };
      if (line.amount > 0) at.debit += line.amount; else at.credit -= line.amount;
      out.set(line.account, at);
    }
    return out;
  };
  /** Each account of a kind with its balance, on the side where that kind normally stands. */
  const side = (kind: AccountKind, from?: string, to?: string) => {
    const found = sums(from, to), sign = kind === 'asset' || kind === 'expense' ? 1 : -1;
    const rows = setup.accounts.filter((account) => account.kind === kind && found.has(account.code)).map((account) => { const { debit, credit } = found.get(account.code)!; return { code: account.code, name: account.name, minor: sign * (debit - credit) }; });
    return { rows: rows.filter((row) => row.minor).map(({ minor, ...row }) => ({ ...row, amount: money(minor) })), total: rows.reduce((sum, row) => sum + row.minor, 0) };
  };
  const out = (entry: Kept): Entry => ({ id: entry.id, date: entry.date, note: entry.note, ...(entry.undoes ? { undoes: entry.undoes } : {}), lines: entry.lines.map((line) => ({ account: line.account, ...(line.amount > 0 ? { debit: money(line.amount) } : { credit: money(-line.amount) }), ...extra(line) })) });
  return {
    post: (entry: Entry): Entry => out(add(entry)),
    /** Takes an entry back with one that is its opposite. The first stays readable. */
    undo(id: string, date: string, undoId = `${id}-undone`): Entry {
      const one = byId.get(id);
      if (!one) throw new Error(`There is no entry ${id}.`);
      const earlier = kept.find((entry) => entry.undoes === id);
      if (earlier) return out(earlier);
      if (one.undoes) throw new Error('This entry already takes another one back.');
      return out(add({ id: undoId, date, note: `Takes back ${id}`, undoes: id, lines: one.lines.map((line) => ({ account: line.account, ...(line.amount > 0 ? { credit: money(line.amount) } : { debit: money(-line.amount) }), ...extra(line), ...(line.foreign ? { foreign: { ...line.foreign, amount: -line.foreign.amount } } : {}) })) }));
    },
    close(until: string) { dayNumber(until); if (closed && until < closed) throw new Error(`The books are already closed up to ${closed}.`); closed = until; },
    closedUntil: () => closed,
    entries: () => kept.map(out),
    account(code: string, from?: string, to?: string) {
      let balance = 0;
      const rows = kept.filter((entry) => !to || entry.date <= to).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).flatMap((entry) => entry.lines.filter((line) => line.account === code).map((line) => { balance += line.amount; return { date: entry.date, entry: entry.id, note: entry.note, amount: money(line.amount), balance: money(balance) }; }));
      return { rows: rows.filter((row) => !from || row.date >= from), balance: money(balance) };
    },
    trialBalance(from?: string, to?: string) {
      const rows = [...sums(from, to)].map(([code, { debit, credit }]) => ({ code, name: accounts.get(code)!.name, debit: money(Math.max(debit - credit, 0)), credit: money(Math.max(credit - debit, 0)), net: debit - credit })).sort((a, b) => (a.code < b.code ? -1 : 1));
      const debit = rows.reduce((sum, row) => sum + Math.max(row.net, 0), 0), credit = rows.reduce((sum, row) => sum + Math.max(-row.net, 0), 0);
      return { rows: rows.map(({ net, ...row }) => row), debit: money(debit), credit: money(credit), balanced: debit === credit };
    },
    /** Income, costs and result for each branch or project. What has no mark is shown as such. */
    results(from?: string, to?: string) {
      const found = new Map<string, { income: number; expense: number }>();
      for (const entry of kept) if ((!from || entry.date >= from) && (!to || entry.date <= to)) for (const line of entry.lines) { const kind = accounts.get(line.account)!.kind; if (kind !== 'income' && kind !== 'expense') continue; const at = found.get(line.mark ?? '(none)') ?? { income: 0, expense: 0 }; at[kind] += kind === 'income' ? -line.amount : line.amount; found.set(line.mark ?? '(none)', at); }
      return [...found].map(([mark, at]) => ({ mark, income: money(at.income), expense: money(at.expense), result: money(at.income - at.expense) })).sort((a, b) => b.result - a.result);
    },
    /** What is held and owed in other currencies on a day, ready for `revalue`. */
    foreignOpen(at?: string) {
      const found = new Map<string, { account: string; currency: string; amount: number; bookedAt: number }>();
      for (const entry of kept) if (!at || entry.date <= at) for (const line of entry.lines) { const kind = accounts.get(line.account)!.kind; if (!line.foreign || (kind !== 'asset' && kind !== 'liability')) continue; const key = `${line.account} ${line.foreign.currency}`, one = found.get(key) ?? { account: line.account, currency: line.foreign.currency, amount: 0, bookedAt: 0 }; one.amount += toMinor(line.foreign.amount, line.foreign.currency); one.bookedAt += line.amount; found.set(key, one); }
      return [...found.values()].filter((one) => one.amount || one.bookedAt).map((one) => ({ ...one, amount: fromMinor(one.amount, one.currency), bookedAt: money(one.bookedAt) }));
    },
    profitAndLoss(from?: string, to?: string) {
      const income = side('income', from, to), expense = side('expense', from, to);
      return { income: income.rows, expense: expense.rows, totalIncome: money(income.total), totalExpense: money(expense.total), profit: money(income.total - expense.total) };
    },
    /** What is owned and owed on a day. The result so far stands in equity, so the two sides are always equal. */
    balanceSheet(at?: string) {
      const assets = side('asset', undefined, at), liabilities = side('liability', undefined, at), equity = side('equity', undefined, at);
      const result = side('income', undefined, at).total - side('expense', undefined, at).total;
      return { assets: assets.rows, liabilities: liabilities.rows, equity: [...equity.rows, ...(result ? [{ code: '', name: 'Result so far', amount: money(result) }] : [])], totalAssets: money(assets.total), totalOwedAndOwn: money(liabilities.total + equity.total + result), balanced: assets.total === liabilities.total + equity.total + result };
    },
    /** Where money came from and went, by the other account of each entry. Mark cash and bank accounts with cash: true. */
    cashFlow(from?: string, to?: string) {
      const isCash = (code: string) => accounts.get(code)!.cash === true, by = new Map<string, number>();
      let opening = 0, change = 0;
      for (const entry of kept) for (const line of entry.lines) {
        if (isCash(line.account)) { if (from && entry.date < from) opening += line.amount; else if (!to || entry.date <= to) change += line.amount; }
        else if (entry.lines.some((other) => isCash(other.account)) && (!from || entry.date >= from) && (!to || entry.date <= to)) by.set(line.account, (by.get(line.account) ?? 0) - line.amount);
      }
      return { opening: money(opening), rows: [...by].filter(([, amount]) => amount).map(([code, amount]) => ({ code, name: accounts.get(code)!.name, amount: money(amount) })), change: money(change), closing: money(opening + change) };
    },
  };
}

export interface OpenItem { id: string; party: string; date: string; due?: string; amount: number; paid?: number; ref?: string }
/** What each customer or supplier owes, by how late it is. Something not yet due is never called late. */
export function agedDebts(items: readonly OpenItem[], at: string, steps: readonly number[] = [30, 60, 90], currency = 'USD') {
  const labels = ['Not due', ...steps.map((step, index) => `${index ? steps[index - 1]! + 1 : 1}-${step}`), `Over ${steps.at(-1)}`], rows = new Map<string, number[]>();
  for (const item of items) {
    const left = toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency);
    if (!left) continue;
    const late = daysBetween(item.due ?? item.date, at), column = late <= 0 ? 0 : 1 + (steps.findIndex((step) => late <= step) + 1 || steps.length + 1) - 1;
    const row = rows.get(item.party) ?? labels.map(() => 0);
    row[column]! += left; rows.set(item.party, row);
  }
  const all = [...rows].map(([party, row]) => ({ party, row, total: row.reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  return { columns: labels, rows: all.map(({ party, row, total }) => ({ party, amounts: row.map((value) => fromMinor(value, currency)), total: fromMinor(total, currency) })), totals: labels.map((_, index) => fromMinor(all.reduce((sum, one) => sum + one.row[index]!, 0), currency)), total: fromMinor(all.reduce((sum, one) => sum + one.total, 0), currency) };
}
/** Puts a payment on open invoices: the ones it names first, then the oldest due. What is left over stays as credit. */
export function spreadPayment(amount: number, items: readonly OpenItem[], named: readonly string[] = [], currency = 'USD') {
  let left = toMinor(amount, currency);
  const order = [...items].sort((a, b) => Number(named.includes(b.id)) - Number(named.includes(a.id)) || dayNumber(a.due ?? a.date) - dayNumber(b.due ?? b.date));
  const parts: Array<{ id: string; amount: number; settled: boolean }> = [];
  for (const item of order) {
    const open = toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), put = Math.min(open, left);
    if (put > 0) { left -= put; parts.push({ id: item.id, amount: fromMinor(put, currency), settled: put === open }); }
  }
  return { parts, credit: fromMinor(left, currency) };
}

export interface BankLine { id: string; date: string; amount: number; text?: string }
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * Matches a bank statement to invoices, bills or payments. An equal amount alone is a match only when nothing else has
 * it; where two fit equally well both are shown and none is chosen. One line may also pay several items of one party.
 */
export function matchBank(lines: readonly BankLine[], items: readonly OpenItem[], options: { days?: number; currency?: string } = {}) {
  const days = options.days ?? 45, currency = options.currency ?? 'USD';
  const open = items.map((item) => ({ item, left: toMinor(item.amount, currency) - toMinor(item.paid ?? 0, currency), words: plain(item.party).split(' ').filter((word) => word.length > 2), refs: [item.id, item.ref ?? ''].map(plain).filter((ref) => ref.length > 2) }));
  const byAmount = new Map<number, typeof open>();
  for (const one of open) byAmount.set(one.left, [...(byAmount.get(one.left) ?? []), one]);
  const taken = new Set<string>(), matched: Array<{ line: string; items: string[]; why: string }> = [], unsure: Array<{ line: string; could: string[]; why: string }> = [], waiting: BankLine[] = [];
  const evidence = (line: BankLine, one: (typeof open)[number]) => {
    const text = ` ${plain(line.text ?? '')} `, ref = one.refs.some((name) => text.includes(` ${name} `)), named = one.words.length > 0 && one.words.filter((word) => text.includes(` ${word} `)).length * 2 >= one.words.length;
    return { score: (ref ? 4 : 0) + (named ? 2 : 0), why: ref ? 'its number is in the text' : named ? 'the name is in the text' : 'the only one with this amount' };
  };
  const take = (line: BankLine, ones: typeof open, why: string) => { ones.forEach((one) => taken.add(one.item.id)); matched.push({ line: line.id, items: ones.map((one) => one.item.id), why }); };
  const near = (line: BankLine) => (byAmount.get(toMinor(line.amount, currency)) ?? []).filter((one) => !taken.has(one.item.id) && Math.abs(daysBetween(one.item.date, line.date)) <= days);
  // Lines with a number or a name in them choose first, so a line that only shares the amount cannot take their item.
  for (const line of lines) {
    const found = near(line).map((one) => ({ one, ...evidence(line, one) })).filter((one) => one.score).sort((a, b) => b.score - a.score);
    if (found.length && found[0]!.score > (found[1]?.score ?? 0)) take(line, [found[0]!.one], found[0]!.why); else waiting.push(line);
  }
  const wanted = new Map<number, number>();
  for (const line of waiting) { const amount = toMinor(line.amount, currency); wanted.set(amount, (wanted.get(amount) ?? 0) + 1); }
  const unmatched: string[] = [];
  for (const line of waiting) {
    const amount = toMinor(line.amount, currency), found = near(line);
    if (found.length === 1 && wanted.get(amount) === 1) { take(line, found, 'the only one with this amount'); continue; }
    if (found.length) { unsure.push({ line: line.id, could: found.map((one) => one.item.id), why: 'the same amount fits more than one' }); continue; }
    const text = ` ${plain(line.text ?? '')} `, parties = new Map<string, typeof open>();
    for (const one of open) if (!taken.has(one.item.id) && Math.sign(one.left) === Math.sign(amount) && one.words.some((word) => text.includes(` ${word} `))) parties.set(one.item.party, [...(parties.get(one.item.party) ?? []), one]);
    const sets: Array<typeof open> = [];
    for (const group of parties.values()) {
      const some = group.slice(0, 16);
      const look = (at: number, left: number, chosen: typeof open): void => {
        if (sets.length > 1) return;
        if (!left && chosen.length > 1) { sets.push(chosen); return; }
        if (at >= some.length || chosen.length >= 6) return;
        if (Math.abs(some[at]!.left) <= Math.abs(left)) look(at + 1, left - some[at]!.left, [...chosen, some[at]!]);
        look(at + 1, left, chosen);
      };
      look(0, amount, []);
    }
    if (sets.length === 1) take(line, sets[0]!, 'together they come to this amount');
    else if (sets.length) unsure.push({ line: line.id, could: [...new Set(sets.flat().map((one) => one.item.id))], why: 'more than one set comes to this amount' });
    else unmatched.push(line.id);
  }
  return { matched, unsure, unmatched, open: open.filter((one) => !taken.has(one.item.id)).map((one) => one.item.id) };
}

/** Loses value year by year and never falls below what is left at the end. Part years count by month from the start. */
export function depreciation(asset: { cost: number; left?: number; years: number; start: string; method?: 'straight' | 'declining' | 'years-digits'; rate?: number; yearEnds?: number; currency?: string }) {
  const { years } = asset, currency = asset.currency ?? 'USD', cost = toMinor(asset.cost, currency), floor = toMinor(asset.left ?? 0, currency), method = asset.method ?? 'straight';
  if (!Number.isInteger(years) || years < 1 || years > 100) throw new Error('The life must be a whole number of years, from 1 to 100.');
  if (floor > cost || floor < 0) throw new Error('What is left at the end must be between nothing and the cost.');
  const ends = asset.yearEnds ?? 12, month = Number(asset.start.slice(5, 7)), first = ((ends - month + 12) % 12) + 1, digitsSum = (years * (years + 1)) / 2, factor = (asset.rate ?? 200) / 100 / years;
  // One full year of the asset's own life, before it is laid over the accounting years.
  const whole: number[] = [];
  for (let year = 0, value = cost; year < years; year += 1) {
    const straight = (value - floor) / (years - year);
    const loss = method === 'straight' ? (cost - floor) / years : method === 'years-digits' ? ((cost - floor) * (years - year)) / digitsSum : year === years - 1 ? value - floor : Math.min(Math.max(value * factor, straight), value - floor);
    whole.push(loss); value -= loss;
  }
  const rows: Array<{ ends: string; loss: number; value: number }> = [];
  let value = cost, exact = 0;
  const firstEnd = monthEnd(addMonths(`${asset.start.slice(0, 8)}01`, first - 1));
  for (let index = 0; index <= years && value > floor; index += 1) {
    exact += (index ? whole[index - 1]! * (12 - first) / 12 : 0) + (index < years ? whole[index]! * first / 12 : 0);
    const now = Math.max(index === years || (first === 12 && index === years - 1) ? floor : cost - roundWhole(exact), floor);
    rows.push({ ends: monthEnd(addMonths(firstEnd, index * 12)), loss: fromMinor(value - now, currency), value: fromMinor(now, currency) });
    value = now;
  }
  return rows;
}

/** Equal monthly payments. The last one clears what rounding left, so the loan ends at exactly nothing. */
export function loanPlan(loan: { amount: number; yearlyRate: number; months: number; start: string; extra?: number; currency?: string }) {
  const currency = loan.currency ?? 'USD', rate = loan.yearlyRate / 1200, amount = toMinor(loan.amount, currency);
  if (!(amount > 0) || !(loan.yearlyRate >= 0) || !Number.isInteger(loan.months) || loan.months < 1 || loan.months > 1200) throw new Error('A loan needs an amount above zero, a rate of zero or more, and 1 to 1200 months.');
  const payment = roundWhole(rate ? (amount * rate) / (1 - (1 + rate) ** -loan.months) : amount / loan.months), extra = toMinor(loan.extra ?? 0, currency), rows = [];
  let left = amount, interestSum = 0;
  for (let month = 1; left > 0 && month <= loan.months; month += 1) {
    const interest = roundWhole(left * rate), pay = month === loan.months ? left + interest : Math.min(payment + extra, left + interest);
    left -= pay - interest; interestSum += interest;
    rows.push({ date: addMonths(loan.start, month), payment: fromMinor(pay, currency), interest: fromMinor(interest, currency), principal: fromMinor(pay - interest, currency), left: fromMinor(left, currency) });
  }
  return { payment: fromMinor(payment, currency), interest: fromMinor(interestSum, currency), paid: fromMinor(amount + interestSum, currency), months: rows.length, rows };
}
/** What a change in the rate between the invoice and its payment gained (above zero) or cost. Rates are your currency for one of theirs. */
export const rateDifference = (amount: number, invoiceRate: number, paidRate: number, currency = 'USD'): number =>
  fromMinor(toMinor(amount * paidRate, currency) - toMinor(amount * invoiceRate, currency), currency);
