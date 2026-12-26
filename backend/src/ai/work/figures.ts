/**
 * What an owner, a bank or a tax office asks of finished accounts: ratios, several companies as one, tax by rate, a
 * customer's statement, commissions, amounts in words and payment codes. Studied in Batch 7 (ERPNext, Odoo, Kill Bill);
 * the code is Xroga's own.
 */
import { daysBetween } from './dates.js';
import { checkKind } from './kinds.js';
import { currencyDigits, fromMinor, toMinor } from './money.js';

export interface YearFigures { cash?: number; receivables?: number; stock?: number; currentAssets?: number; assets?: number; payables?: number; currentLiabilities?: number; liabilities?: number; equity?: number; sales?: number; cost?: number; expenses?: number; interest?: number; tax?: number; profit?: number; purchases?: number; fixedCosts?: number; days?: number; /** Balances at the start, so that turnover uses the middle of the two. */ before?: { receivables?: number; stock?: number; payables?: number; assets?: number; equity?: number } }
/** Ratios with how each is worked out. One that lacks a figure says which, and none is guessed. */
export function ratios(given: YearFigures) {
  const f: YearFigures = { ...given }, out: Array<{ name: string; value: number | null; as: 'times' | 'percent' | 'days' | 'amount'; how: string; missing?: string[] }> = [];
  f.equity ??= f.assets !== undefined && f.liabilities !== undefined ? f.assets - f.liabilities : undefined;
  f.profit ??= f.sales !== undefined && f.cost !== undefined && f.expenses !== undefined ? f.sales - f.cost - f.expenses - (f.interest ?? 0) - (f.tax ?? 0) : undefined;
  const days = f.days ?? 365, middle = (name: 'receivables' | 'stock' | 'payables' | 'assets' | 'equity') => (f[name] === undefined ? undefined : f.before?.[name] === undefined ? f[name] : (f[name]! + f.before[name]!) / 2);
  const add = (name: string, as: 'times' | 'percent' | 'days' | 'amount', how: string, need: Record<string, number | undefined>, work: (v: Record<string, number>) => number) => {
    const missing = Object.keys(need).filter((one) => need[one] === undefined), value = missing.length ? NaN : work(need as Record<string, number>);
    out.push({ name, value: Number.isFinite(value) ? Number((as === 'percent' ? value * 100 : value).toFixed(as === 'days' ? 1 : 2)) : null, as, how, ...(missing.length ? { missing } : Number.isFinite(value) ? {} : { missing: ['it would divide by nothing'] }) });
  };
  // A loss or a debt larger than what is owned makes these ratios say the opposite of what they seem to.
  const own = middle('equity') === undefined || middle('equity')! > 0 ? middle('equity') : NaN;
  add('current ratio', 'times', 'current assets ÷ current liabilities', { currentAssets: f.currentAssets, currentLiabilities: f.currentLiabilities }, (v) => v.currentAssets! / v.currentLiabilities!);
  add('quick ratio', 'times', '(current assets − stock) ÷ current liabilities', { currentAssets: f.currentAssets, stock: f.stock, currentLiabilities: f.currentLiabilities }, (v) => (v.currentAssets! - v.stock!) / v.currentLiabilities!);
  add('cash ratio', 'times', 'cash ÷ current liabilities', { cash: f.cash, currentLiabilities: f.currentLiabilities }, (v) => v.cash! / v.currentLiabilities!);
  add('debt to equity', 'times', 'liabilities ÷ equity', { liabilities: f.liabilities, equity: f.equity === undefined ? undefined : f.equity > 0 ? f.equity : NaN }, (v) => v.liabilities! / v.equity!);
  add('gross margin', 'percent', '(sales − cost) ÷ sales', { sales: f.sales, cost: f.cost }, (v) => (v.sales! - v.cost!) / v.sales!);
  add('net margin', 'percent', 'profit ÷ sales', { profit: f.profit, sales: f.sales }, (v) => v.profit! / v.sales!);
  add('return on assets', 'percent', 'profit ÷ assets', { profit: f.profit, assets: middle('assets') }, (v) => v.profit! / v.assets!);
  add('return on equity', 'percent', 'profit ÷ equity', { profit: f.profit, equity: own }, (v) => v.profit! / v.equity!);
  add('interest cover', 'times', '(profit + tax + interest) ÷ interest', { profit: f.profit, interest: f.interest }, (v) => (v.profit! + (f.tax ?? 0) + v.interest!) / v.interest!);
  add('days until customers pay', 'days', 'receivables ÷ sales × days', { receivables: middle('receivables'), sales: f.sales }, (v) => v.receivables! / v.sales! * days);
  add('days of stock', 'days', 'stock ÷ cost × days', { stock: middle('stock'), cost: f.cost }, (v) => v.stock! / v.cost! * days);
  add('days until suppliers are paid', 'days', 'payables ÷ purchases × days', { payables: middle('payables'), purchases: f.purchases ?? f.cost }, (v) => v.payables! / v.purchases! * days);
  add('break-even sales', 'amount', 'fixed costs ÷ gross margin', { fixedCosts: f.fixedCosts, sales: f.sales, cost: f.cost }, (v) => (v.sales! > v.cost! ? v.fixedCosts! / ((v.sales! - v.cost!) / v.sales!) : NaN));
  const read = (name: string) => out.find((one) => one.name === name)?.value, cycle = [read('days until customers pay'), read('days of stock'), read('days until suppliers are paid')];
  if (cycle.every((one) => typeof one === 'number')) out.push({ name: 'cash cycle', value: Number((cycle[0]! + cycle[1]! - cycle[2]!).toFixed(1)), as: 'days', how: 'days until customers pay + days of stock − days until suppliers are paid' });
  return { ratios: out.filter((one) => one.value !== null), notPossible: out.filter((one) => one.value === null).map((one) => ({ name: one.name, missing: one.missing })), profit: f.profit ?? null, equity: f.equity ?? null };
}

type AccountKind = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export interface Company { name: string; /** What one unit of its currency is worth: at the end, over the year, and when it was bought. */ rate?: number; averageRate?: number; equityRate?: number; /** The part the group owns, from 0 to 1. */ owned?: number; accounts: ReadonlyArray<{ code: string; name?: string; kind: AccountKind; amount: number }> }
/** Several companies as one: other currencies turned over, what they owe and sell each other taken out, and the part that belongs to outsiders. Amounts are positive on their natural side. */
export function consolidate(companies: readonly Company[], between: ReadonlyArray<{ one: { company: string; account: string }; other: { company: string; account: string }; amount?: number }> = [], currency = 'USD') {
  const debit = (kind: AccountKind) => kind === 'asset' || kind === 'expense', total = new Map<string, { code: string; name: string; kind: AccountKind; amount: number; from: Record<string, number> }>(), problems: string[] = [], held = new Map<string, { kind: AccountKind; amount: number }>();
  let turned = 0, outside = 0, outsideProfit = 0;
  for (const company of companies) {
    let sum = 0, profit = 0, worth = 0, before = 0;
    for (const account of company.accounts) {
      const rate = account.kind === 'income' || account.kind === 'expense' ? company.averageRate ?? company.rate ?? 1 : account.kind === 'equity' ? company.equityRate ?? company.rate ?? 1 : company.rate ?? 1;
      const minor = toMinor(account.amount * rate, currency), sign = debit(account.kind) ? 1 : -1, row = total.get(account.code) ?? { code: account.code, name: account.name ?? account.code, kind: account.kind, amount: 0, from: {} };
      if (row.kind !== account.kind) throw new Error(`Account ${account.code} is ${row.kind} in one company and ${account.kind} in ${company.name}.`);
      before += sign * account.amount; sum += sign * minor; row.amount += minor; row.from[company.name] = fromMinor((row.from[company.name] === undefined ? 0 : toMinor(row.from[company.name]!, currency)) + minor, currency); total.set(account.code, row);
      const key = JSON.stringify([company.name, account.code]); held.set(key, { kind: account.kind, amount: (held.get(key)?.amount ?? 0) + minor });
      if (account.kind === 'income') profit += minor; if (account.kind === 'expense') profit -= minor; if (account.kind === 'equity') worth += minor;
    }
    if (Math.abs(before) > 0.01) problems.push(`${company.name} does not balance: ${Math.abs(Number(before.toFixed(2)))} too much on the ${before > 0 ? 'debit' : 'credit'} side.`);
    else turned += sum;
    const others = 1 - (company.owned ?? 1);
    if (others > 0) { outsideProfit += Math.round(profit * others); outside += Math.round((worth + profit + (Math.abs(before) > 0.01 ? 0 : sum)) * others); }
  }
  const taken = between.map((pair) => {
    const read = (side: { company: string; account: string }) => { const found = held.get(JSON.stringify([side.company, side.account])); if (!found) throw new Error(`${side.company} has no account ${side.account}.`); return found; }, a = read(pair.one), b = read(pair.other);
    if (debit(a.kind) === debit(b.kind)) throw new Error(`${pair.one.account} and ${pair.other.account} are on the same side, so they cannot cancel out.`);
    const amount = pair.amount === undefined ? Math.min(a.amount, b.amount) : toMinor(pair.amount, currency);
    if (pair.amount === undefined && a.amount !== b.amount) problems.push(`${pair.one.company} and ${pair.other.company} do not agree: ${fromMinor(a.amount, currency)} against ${fromMinor(b.amount, currency)}. The smaller was taken out.`);
    if (amount > a.amount || amount > b.amount) problems.push(`More was taken out between ${pair.one.company} and ${pair.other.company} than one of them shows.`);
    total.get(pair.one.account)!.amount -= amount; total.get(pair.other.account)!.amount -= amount;
    return { between: `${pair.one.company} – ${pair.other.company}`, accounts: [pair.one.account, pair.other.account], amount: fromMinor(amount, currency) };
  });
  const rows = [...total.values()], of = (kind: AccountKind) => rows.filter((row) => row.kind === kind).reduce((sum, row) => sum + row.amount, 0), profit = of('income') - of('expense');
  return { accounts: rows.map((row) => ({ ...row, amount: fromMinor(row.amount, currency) })).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })), assets: fromMinor(of('asset'), currency), liabilities: fromMinor(of('liability'), currency), equity: fromMinor(of('equity'), currency), profit: fromMinor(profit, currency), currencyDifference: fromMinor(turned, currency), outsideOwners: { ofEquity: fromMinor(outside, currency), ofProfit: fromMinor(outsideProfit, currency) }, takenOut: taken, balances: problems.every((one) => !/does not balance/.test(one)) && of('asset') === of('liability') + of('equity') + profit + turned, problems };
}

/** Tax by rate for a return: what was charged, what may be taken back and what is to pay, with papers whose tax does not fit their rate. */
export function taxSummary(papers: ReadonlyArray<{ id: string; date: string; kind: 'sale' | 'purchase'; net: number; rate: number; tax?: number; credit?: boolean; /** The buyer reports the tax. */ reverse?: boolean; /** Tax that may not be taken back. */ blocked?: boolean }>, from: string, to: string, currency = 'USD') {
  const rows = new Map<string, { kind: 'sale' | 'purchase'; rate: number; reverse: boolean; net: number; tax: number; papers: number }>(), check: Array<{ id: string; tax: number; expected: number }> = [];
  let charged = 0, back = 0, blocked = 0, left = 0;
  for (const paper of papers) {
    if (paper.date < from || paper.date > to) { left += 1; continue; }
    if (!(paper.rate >= 0)) throw new Error(`“${paper.id}” has no tax rate. Write 0 where there is none.`);
    const sign = paper.credit ? -1 : 1, net = toMinor(Math.abs(paper.net), currency) * sign, expected = Math.round(Number((Math.abs(net) * paper.rate / 100).toPrecision(15))) * sign, tax = paper.tax === undefined || paper.reverse ? expected : toMinor(Math.abs(paper.tax), currency) * sign;
    if (Math.abs(tax - expected) > 2) check.push({ id: paper.id, tax: fromMinor(tax, currency), expected: fromMinor(expected, currency) });
    const key = JSON.stringify([paper.kind, paper.rate, Boolean(paper.reverse)]), row = rows.get(key) ?? { kind: paper.kind, rate: paper.rate, reverse: Boolean(paper.reverse), net: 0, tax: 0, papers: 0 };
    // For a reversed sale the seller owes nothing; for a reversed purchase the buyer owes it and may take it back.
    const counts = paper.reverse && paper.kind === 'sale' ? 0 : tax; row.net += net; row.tax += counts; row.papers += 1; rows.set(key, row);
    if (paper.kind === 'sale') charged += counts; else { if (paper.reverse) charged += tax; if (paper.blocked) blocked += tax; else back += tax; }
  }
  const money = (minor: number) => fromMinor(minor, currency);
  return { rates: [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind) * -1 || b.rate - a.rate).map((row) => ({ ...row, net: money(row.net), tax: money(row.tax) })), charged: money(charged), takenBack: money(back), notTakenBack: money(blocked), toPay: money(charged - back), check, outsidePeriod: left };
}
/** What a customer gets sent: the balance brought forward, each paper with the balance after it, and what is late. */
export function accountStatement(moves: ReadonlyArray<{ date: string; kind: 'invoice' | 'payment' | 'credit'; ref: string; amount: number; due?: string }>, from: string, to: string, currency = 'USD') {
  const sorted = moves.map((move, index) => ({ move, index })).sort((a, b) => a.move.date.localeCompare(b.move.date) || a.index - b.index).map(({ move }) => move), signed = (move: { kind: string; amount: number }) => toMinor(Math.abs(move.amount), currency) * (move.kind === 'invoice' ? 1 : -1);
  const opening = sorted.filter((move) => move.date < from).reduce((sum, move) => sum + signed(move), 0); let balance = opening, paid = sorted.filter((move) => move.date <= to && move.kind !== 'invoice').reduce((sum, move) => sum - signed(move), 0);
  const lines = sorted.filter((move) => move.date >= from && move.date <= to).map((move) => { balance += signed(move); return { date: move.date, kind: move.kind, ref: move.ref, amount: fromMinor(signed(move), currency), balance: fromMinor(balance, currency) }; });
  // Payments are put on the oldest invoices; the statement says so, since a customer may have meant another.
  const late = sorted.filter((move) => move.kind === 'invoice' && move.date <= to).map((move) => { const all = signed(move), covered = Math.min(paid, all); paid -= covered; return { ref: move.ref, due: move.due ?? move.date, left: all - covered }; }).filter((one) => one.left > 0 && one.due < to).map((one) => ({ ref: one.ref, daysLate: daysBetween(one.due, to), left: fromMinor(one.left, currency) }));
  return { from, to, opening: fromMinor(opening, currency), lines, closing: fromMinor(balance, currency), late, note: 'Payments are counted against the oldest invoices first.' };
}
/** Commission by steps. `whole` pays the rate reached on everything; otherwise each step pays only for what lies in it. Refunds are negative sales. */
export function commission(sales: ReadonlyArray<{ person: string; amount: number; profit?: number; paid?: boolean }>, plan: { by?: 'amount' | 'profit'; steps: ReadonlyArray<{ from: number; percent: number }>; whole?: boolean; onlyPaid?: boolean; most?: number }, currency = 'USD') {
  const steps = [...plan.steps].sort((a, b) => a.from - b.from), by = new Map<string, { base: number; waiting: number; sales: number }>();
  if (!steps.length) throw new Error('Give at least one step, such as {"from":0,"percent":5}.');
  for (const sale of sales) {
    const value = plan.by === 'profit' ? sale.profit : sale.amount; if (value === undefined) throw new Error(`A sale by ${sale.person} has no profit.`);
    const row = by.get(sale.person) ?? { base: 0, waiting: 0, sales: 0 }, minor = toMinor(value, currency); row.sales += 1; if (plan.onlyPaid && !sale.paid) row.waiting += minor; else row.base += minor; by.set(sale.person, row);
  }
  const people = [...by].map(([person, row]) => {
    const reached = steps.filter((step) => row.base >= toMinor(step.from, currency)).at(-1), next = steps.find((step) => toMinor(step.from, currency) > row.base);
    const parts = plan.whole ? (reached ? [{ on: row.base, percent: reached.percent }] : []) : steps.map((step, index) => ({ on: Math.max(0, Math.min(row.base, steps[index + 1] ? toMinor(steps[index + 1]!.from, currency) : Infinity) - toMinor(step.from, currency)), percent: step.percent })).filter((part) => part.on > 0);
    const earned = parts.reduce((sum, part) => sum + Math.round(Number((part.on * part.percent / 100).toPrecision(15))), 0), paid = plan.most === undefined ? earned : Math.min(earned, toMinor(plan.most, currency));
    return { person, sales: row.sales, base: fromMinor(row.base, currency), commission: fromMinor(paid, currency), parts: parts.map((part) => ({ on: fromMinor(part.on, currency), percent: part.percent })), ...(paid < earned ? { cutAt: plan.most } : {}), ...(row.waiting ? { waitingForPayment: fromMinor(row.waiting, currency) } : {}), ...(next ? { toNextStep: fromMinor(toMinor(next.from, currency) - row.base, currency) } : {}) };
  }).sort((a, b) => b.commission - a.commission);
  return { people, total: fromMinor(people.reduce((sum, one) => sum + toMinor(one.commission, currency), 0), currency) };
}

const SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const words = (value: number, indian: boolean): string => {
  if (value < 20) return SMALL[value]!; if (value < 100) return TENS[Math.floor(value / 10)]! + (value % 10 ? `-${SMALL[value % 10]}` : '');
  if (value < 1000) return `${SMALL[Math.floor(value / 100)]} hundred${value % 100 ? ` ${words(value % 100, indian)}` : ''}`;
  const [size, name] = (indian ? [[1e7, 'crore'], [1e5, 'lakh'], [1e3, 'thousand']] as const : [[1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const).find(([one]) => value >= one)!, rest = value % size;
  return `${words(Math.floor(value / size), indian)} ${name}${rest ? ` ${words(rest, indian)}` : ''}`;
};
/** An amount in English words, as cheques and invoices want it, in millions or in lakh and crore. */
export function amountInWords(amount: number, currency = 'USD', style: 'western' | 'indian' = /^(?:INR|PKR|BDT|NPR|LKR)$/.test(currency) ? 'indian' : 'western'): string {
  const minor = toMinor(Math.abs(amount), currency), size = 10 ** currencyDigits(currency), whole = Math.floor(minor / size), part = minor % size, name = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'name' }).formatToParts(whole).find((one) => one.type === 'currency')!.value;
  return `${amount < 0 && minor ? 'minus ' : ''}${words(whole, style === 'indian')} ${name}${part ? ` and ${String(part).padStart(String(size).length - 1, '0')}/${size}` : ''} only`.replace(/^./, (letter) => letter.toUpperCase());
}

const crc = (text: string) => { let sum = 0xffff; for (const one of text) { sum ^= one.charCodeAt(0) << 8; for (let bit = 0; bit < 8; bit += 1) sum = (sum & 0x8000 ? (sum << 1) ^ 0x1021 : sum << 1) & 0xffff; } return sum.toString(16).toUpperCase().padStart(4, '0'); };
const latin = (text: string, most: number) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/ß/g, 'ss').replace(/[^\x20-\x7e]/g, '').trim().slice(0, most);
export type PayTo = { name: string; amount?: number; text?: string } & ({ kind: 'sepa'; iban: string; bic?: string; ref?: string } | { kind: 'upi'; id: string } | { kind: 'pix'; key: string; city: string; ref?: string } | { kind: 'promptpay'; id: string } | { kind: 'paynow'; id: string; until?: string });
/** The text inside a payment QR code that a bank app reads and fills in. It moves no money: the payer still confirms. Draw it with a QR maker. */
export function paymentCode(to: PayTo): { text: string; reads: string; currency: string } {
  if (to.amount !== undefined && !(to.amount > 0)) throw new Error('The amount must be more than nothing.');
  const currency = { sepa: 'EUR', upi: 'INR', pix: 'BRL', promptpay: 'THB', paynow: 'SGD' }[to.kind], amount = to.amount === undefined ? '' : fromMinor(toMinor(to.amount, currency), currency).toFixed(2);
  if (!currency) throw new Error(`There is no payment code of the kind “${String((to as { kind?: unknown }).kind ?? '')}”; use sepa, upi, pix, promptpay or paynow.`);
  if (!to.name?.trim()) throw new Error('Say who is paid (name).');
  if (to.kind === 'sepa') {
    const read = checkKind(to.iban, 'iban'); if (!read.ok) throw new Error(`The IBAN is wrong: ${read.why}.`);
    if (to.amount !== undefined && to.amount > 999_999_999.99) throw new Error('A SEPA code holds at most 999,999,999.99.');
    if (to.ref && to.text) throw new Error('A SEPA code carries either a reference or a text, not both.');
    if (to.ref && !/^RF\d{2}[A-Z\d]{1,21}$/.test(to.ref.replace(/\s/g, ''))) throw new Error('A creditor reference begins with RF. Put anything else in text.');
    // The last line that says something ends the code; the bank's own letters stay as they are, since it is read as UTF-8.
    const line = (text: string, most: number) => [...text.replace(/\s+/g, ' ').trim()].slice(0, most).join('');
    return { currency, reads: 'European bank apps', text: ['BCD', '002', '1', 'SCT', (to.bic ?? '').replace(/\s/g, ''), line(to.name, 70), to.iban.replace(/\s/g, '').toUpperCase(), amount ? `EUR${amount}` : '', '', (to.ref ?? '').replace(/\s/g, ''), line(to.text ?? '', 140)].join('\n').replace(/\n+$/, '') };
  }
  if (to.kind === 'upi') { if (!/^[\w.-]{2,256}@[a-zA-Z][\w.]{1,63}$/.test(to.id)) throw new Error('A UPI id looks like name@bank.'); return { currency, reads: 'Indian UPI apps', text: `upi://pay?${[['pa', to.id], ['pn', to.name.trim()], ['am', amount], ['cu', 'INR'], ['tn', to.text?.slice(0, 80)]].filter(([, value]) => value).map(([name, value]) => `${name}=${name === 'pa' ? value : encodeURIComponent(value!)}`).join('&')}` }; }
  const tag = (id: number, value: string | undefined) => { if (!value) return ''; if (value.length > 99) throw new Error('A part of the code is too long.'); return `${String(id).padStart(2, '0')}${String(value.length).padStart(2, '0')}${value}`; };
  let account = '', city = '', extra = '';
  if (to.kind === 'pix') { if (!to.key?.trim()) throw new Error('Give the Pix key.'); account = tag(26, tag(0, 'br.gov.bcb.pix') + tag(1, to.key.trim()) + tag(2, latin(to.text ?? '', Math.max(0, 73 - to.key.trim().length)))); city = latin(to.city ?? '', 15); if (!city) throw new Error('A Pix code needs the city of who is paid.'); extra = tag(62, tag(5, (to.ref ?? '').replace(/[^A-Za-z\d]/g, '').slice(0, 25) || '***')); }
  else if (to.kind === 'promptpay') { const digits = to.id.replace(/\D/g, ''), phone = digits.length === 10 && digits.startsWith('0') ? `0066${digits.slice(1)}` : digits.length === 11 && digits.startsWith('66') ? `00${digits}` : ''; if (!phone && digits.length !== 13 && digits.length !== 15) throw new Error('A PromptPay id is a Thai mobile number, a 13-digit tax or identity number, or a 15-digit wallet.'); account = tag(29, tag(0, 'A000000677010111') + (phone ? tag(1, phone) : digits.length === 13 ? tag(2, digits) : tag(3, digits))); city = 'BANGKOK'; }
  else { const id = to.id.replace(/\s/g, '').toUpperCase(), mobile = /^(?:\+?65)?([3689]\d{7})$/.exec(id); if (!mobile && !/^(?:\d{8,9}|\d{4}\d{5}|T\d{2}[A-Z]{2}\d{4})[A-Z][A-Z\d]{0,3}$/.test(id)) throw new Error('A PayNow id is a Singapore mobile number or a UEN.'); account = tag(26, tag(0, 'SG.PAYNOW') + tag(1, mobile ? '0' : '2') + tag(2, mobile ? `+65${mobile[1]}` : id) + tag(3, amount ? '0' : '1') + tag(4, to.until?.replace(/-/g, ''))); city = 'Singapore'; extra = tag(62, tag(1, latin(to.text ?? '', 25))); }
  const body = `${tag(0, '01')}${to.kind === 'pix' ? '' : tag(1, amount ? '12' : '11')}${account}${tag(52, '0000')}${tag(53, { pix: '986', promptpay: '764', paynow: '702' }[to.kind])}${tag(54, amount)}${tag(58, { pix: 'BR', promptpay: 'TH', paynow: 'SG' }[to.kind])}${tag(59, latin(to.name, 25) || 'NA')}${tag(60, city)}${extra}6304`;
  return { currency, reads: { pix: 'Brazilian bank apps', promptpay: 'Thai bank apps', paynow: 'Singapore bank apps' }[to.kind], text: body + crc(body) };
}
