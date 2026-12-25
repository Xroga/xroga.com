/**
 * What a shop needs beside its cart: price lists, gift cards and points, variants, orders taken before the goods exist,
 * and a till that is opened, counted and closed. Studied in Batch 7 (Odoo, ERPNext, Medusa, Saleor, Vendure); the code
 * is Xroga's own.
 */
import { addDays, dayNumber } from './dates.js';
import { fromMinor, roundWhole, toMinor } from './money.js';

export interface PriceRule {
  id: string; product?: string; category?: string; groups?: readonly string[]; countries?: readonly string[]; currency?: string;
  /** From this many pieces. */ least?: number; from?: string; until?: string;
  /** One of these: a price, a percentage off, or a percentage on the cost. */ price?: number; percentOff?: number; percentOnCost?: number;
  /** Ends such as 0.99, or a step such as 0.05. */ roundTo?: number; plus?: number; leastMargin?: number;
}
export interface Priced { price: number; rule?: string; full: number; next?: { from: number; price: number } }
/** The price of one piece for this buyer today: the lowest one a rule gives, never above the normal price unless `lists` is "closest". */
export function priceFor(ask: { product: string; category?: string; price: number; cost?: number; quantity?: number; group?: string; country?: string; currency?: string; today: string }, rules: readonly PriceRule[], lists: 'lowest' | 'closest' = 'lowest'): Priced {
  const currency = ask.currency ?? 'USD', day = dayNumber(ask.today), quantity = ask.quantity ?? 1, full = toMinor(ask.price, currency);
  const fits = (rule: PriceRule) => (!rule.product || rule.product === ask.product) && (!rule.category || rule.category === ask.category)
    && (!rule.groups?.length || (ask.group !== undefined && rule.groups.includes(ask.group))) && (!rule.countries?.length || (ask.country !== undefined && rule.countries.includes(ask.country)))
    && (!rule.currency || rule.currency.toUpperCase() === currency.toUpperCase()) && (!rule.from || dayNumber(rule.from) <= day) && (!rule.until || dayNumber(rule.until) >= day);
  const worth = (rule: PriceRule): number => {
    if ([rule.price, rule.percentOff, rule.percentOnCost].filter((one) => one !== undefined).length !== 1) throw new Error(`${rule.id}: give a price, a percentage off, or a percentage on the cost.`);
    if (rule.percentOnCost !== undefined && ask.cost === undefined) throw new Error(`${rule.id}: the cost of ${ask.product} is needed.`);
    let price = rule.price !== undefined ? rule.price : rule.percentOff !== undefined ? ask.price * (1 - rule.percentOff / 100) : ask.cost! * (1 + rule.percentOnCost! / 100);
    if (rule.roundTo) price = Number((Math.round(Number((price / rule.roundTo).toPrecision(12))) * rule.roundTo).toPrecision(12));
    price += rule.plus ?? 0;
    if (rule.leastMargin !== undefined && ask.cost !== undefined) price = Math.max(price, ask.cost + rule.leastMargin);
    return Math.max(toMinor(price, currency), 0);
  };
  const near = (rule: PriceRule) => (rule.product ? 8 : 0) + (rule.category ? 4 : 0) + (rule.groups?.length ? 2 : 0) + (rule.countries?.length ? 1 : 0);
  const best = (count: number): { price: number; rule?: string } => {
    const open = rules.filter((rule) => fits(rule) && (rule.least ?? 1) <= count).map((rule) => ({ price: worth(rule), rule: rule.id, near: near(rule), least: rule.least ?? 1 }));
    if (!open.length) return { price: full };
    const one = open.sort((a, b) => (lists === 'closest' ? b.near - a.near || b.least - a.least : 0) || a.price - b.price)[0]!;
    return lists === 'lowest' && one.price >= full ? { price: full } : { price: one.price, rule: one.rule };
  };
  const now = best(quantity), later = [...new Set(rules.filter((rule) => fits(rule) && (rule.least ?? 1) > quantity).map((rule) => rule.least!))].sort((a, b) => a - b).map((from) => ({ from, price: best(from).price })).find((step) => step.price < now.price);
  return { price: fromMinor(now.price, currency), full: fromMinor(full, currency), ...(now.rule ? { rule: now.rule } : {}), ...(later ? { next: { from: later.from, price: fromMinor(later.price, currency) } } : {}) };
}

/** Every variant from its choices, without the pairs that do not exist. */
export function variants(choices: Readonly<Record<string, readonly string[]>>, not: ReadonlyArray<Readonly<Record<string, string>>> = [], most = 1_000): Array<Record<string, string>> {
  const names = Object.keys(choices), total = names.reduce((all, name) => all * choices[name]!.length, 1);
  if (total > 50_000) throw new Error(`That makes ${total} variants. Take choices away, or make some of them a note on the order.`);
  let out: Array<Record<string, string>> = [{}];
  for (const name of names) out = out.flatMap((one) => choices[name]!.map((value) => ({ ...one, [name]: value })));
  out = out.filter((one) => !not.some((pair) => Object.keys(pair).length > 0 && Object.keys(pair).every((name) => one[name] === pair[name])));
  if (out.length > most) throw new Error(`${out.length} variants are more than ${most}.`);
  return out;
}

export interface CardMove { id: string; day: string; amount: number; until?: string; order?: string }
/**
 * createCard({ kind, moves }): a gift card or a points account. It never goes below nothing, the amounts that run out
 * first are used first, and one id counts once. Points are whole; a gift card holds money.
 */
export function createCard(setup: { kind?: 'money' | 'points'; currency?: string; moves?: readonly CardMove[]; blocked?: boolean }) {
  const points = setup.kind === 'points', small = (amount: number) => (points ? Math.trunc(amount) : toMinor(amount, setup.currency)), big = (amount: number) => (points ? amount : fromMinor(amount, setup.currency));
  const moves: CardMove[] = [];
  const lots = (day: string) => {
    const open: Array<{ left: number; until: string; id: string }> = [];
    let gone = 0;
    const at = dayNumber(day), dead = (now: number) => { for (const lot of open) if (lot.left && lot.until && dayNumber(lot.until) < now) { gone += lot.left; lot.left = 0; } };
    for (const move of moves.filter((one) => dayNumber(one.day) <= at).sort((a, b) => dayNumber(a.day) - dayNumber(b.day))) {
      dead(dayNumber(move.day));
      let amount = small(move.amount);
      if (amount > 0) { open.push({ left: amount, until: move.until ?? '', id: move.id }); continue; }
      for (const lot of open.filter((one) => one.left).sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999'))) { const take = Math.min(lot.left, -amount); lot.left -= take; amount += take; if (!amount) break; }
    }
    dead(at);
    return { open: open.filter((lot) => lot.left), gone };
  };
  const balance = (day: string) => big(lots(day).open.reduce((sum, lot) => sum + lot.left, 0));
  const add = (move: CardMove): number => {
    const known = moves.find((one) => one.id === move.id);
    if (known) { if (small(known.amount) !== small(move.amount)) throw new Error(`${move.id} is already written with another amount.`); return balance(move.day); }
    if (!small(move.amount)) throw new Error('The amount is nothing.');
    if (move.amount < 0) {
      if (setup.blocked) throw new Error('This card is blocked.');
      const have = balance(move.day);
      if (small(have) + small(move.amount) < 0) throw new Error(`Only ${have} is left on it.`);
    }
    moves.push({ ...move });
    return balance(move.day);
  };
  for (const move of setup.moves ?? []) add(move);
  return {
    add, balance, moves: () => [...moves],
    /** What it can pay of a total, and what stays to pay in another way. */
    pay(total: number, day: string): { fromCard: number; left: number } { const use = setup.blocked ? 0 : Math.min(small(balance(day)), small(total)); return { fromCard: big(use), left: big(small(total) - use) }; },
    /** What runs out in the next days, to warn about. */
    runsOut(day: string, days = 30) { return lots(day).open.filter((lot) => lot.until && dayNumber(lot.until) <= dayNumber(day) + days).map((lot) => ({ amount: big(lot.left), until: lot.until })).sort((a, b) => a.until.localeCompare(b.until)); },
    expired: (day: string) => big(lots(day).gone),
  };
}
/** Points earned on what was really paid, by the level the buyer has reached. */
export function pointsFor(paid: number, spentBefore: number, levels: ReadonlyArray<{ name: string; from: number; perUnit: number }>, today: string, lastDays?: number) {
  const order = [...levels].sort((a, b) => a.from - b.from);
  if (!order.length || order[0]!.from !== 0) throw new Error('The lowest level must start at 0, so that everyone has one.');
  const at = (spent: number) => order.filter((level) => level.from <= spent).at(-1)!, level = at(spentBefore), after = at(spentBefore + Math.max(paid, 0)), next = order.find((one) => one.from > spentBefore + Math.max(paid, 0));
  return { level: level.name, points: Math.floor(Number((Math.max(paid, 0) * level.perUnit).toPrecision(12))), levelAfter: after.name, ...(next ? { toNext: { name: next.name, spend: Number((next.from - spentBefore - Math.max(paid, 0)).toFixed(3)) } } : {}), ...(lastDays ? { until: addDays(today, lastDays) } : {}) };
}

/** Orders taken before the goods exist: first come, first served, up to a limit, and shared out as they arrive. */
export function preorders(orders: ReadonlyArray<{ id: string; quantity: number; at: string }>, limit: number, arrivals: ReadonlyArray<{ day: string; quantity: number }> = []) {
  const line = [...orders].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), taken: Array<{ id: string; quantity: number; day?: string }> = [], refused: string[] = [];
  let used = 0;
  const come = [...arrivals].sort((a, b) => a.day.localeCompare(b.day));
  for (const order of line) {
    if (!(order.quantity > 0) || used + order.quantity > limit) { refused.push(order.id); continue; }
    used += order.quantity;
    let sum = 0; const day = come.find((one) => (sum += one.quantity) >= used)?.day;
    taken.push({ id: order.id, quantity: order.quantity, ...(day ? { day } : {}) });
  }
  return { taken, refused, left: limit - used };
}

/** What a return gives back: the price really paid for those pieces, discounts and tax counted, and never more than was paid. */
export function refundFor(order: { lines: ReadonlyArray<{ id: string; quantity: number; total: number; returned?: number }>; delivery?: number; refunded?: number; currency?: string; sentOn?: string }, back: ReadonlyArray<{ id: string; quantity: number }>, options: { fee?: number; withDelivery?: boolean; today?: string; days?: number } = {}) {
  const currency = order.currency;
  if (options.days !== undefined && order.sentOn && options.today && dayNumber(options.today) - dayNumber(order.sentOn) > options.days) throw new Error(`The ${options.days} days for a return are over.`);
  const lines = back.map((one) => {
    const line = order.lines.find((each) => each.id === one.id);
    if (!line) throw new Error(`There is no line ${one.id} in the order.`);
    const before = line.returned ?? 0;
    if (!(one.quantity > 0) || before + one.quantity > line.quantity) throw new Error(`${one.id}: ${line.quantity - before} can still come back.`);
    // Shares of the line that add up to it exactly, however it comes back.
    const all = toMinor(line.total, currency), upTo = (count: number) => roundWhole(all * count / line.quantity);
    return { id: one.id, quantity: one.quantity, amount: upTo(before + one.quantity) - upTo(before) };
  });
  const goods = lines.reduce((sum, line) => sum + line.amount, 0), paid = order.lines.reduce((sum, line) => sum + toMinor(line.total, currency), 0) + toMinor(order.delivery ?? 0, currency);
  const wanted = Math.max(goods + (options.withDelivery ? toMinor(order.delivery ?? 0, currency) : 0) - toMinor(options.fee ?? 0, currency), 0), refund = Math.min(wanted, Math.max(paid - toMinor(order.refunded ?? 0, currency), 0));
  return { refund: fromMinor(refund, currency), lines: lines.map((line) => ({ ...line, amount: fromMinor(line.amount, currency) })) };
}

/** Coins and notes to give back, fewest pieces first. Cash is rounded to the smallest coin where a country has no cents. */
export function giveChange(total: number, given: number, pieces: readonly number[] = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01], currency = 'USD', have?: Readonly<Record<string, number>>): { due: number; change: number; missing?: number; pieces: Array<{ piece: number; count: number }>; cannot?: string } {
  const coins = pieces.filter((piece) => fromMinor(toMinor(piece, currency), currency) === piece).map((piece) => toMinor(piece, currency)).filter((piece) => piece > 0).sort((a, b) => b - a), least = coins.at(-1) ?? 1, due = roundWhole(toMinor(total, currency) / least) * least, back = toMinor(given, currency) - due;
  if (back < 0) return { due: fromMinor(due, currency), change: 0, missing: fromMinor(-back, currency), pieces: [] };
  const stock = (piece: number) => (have ? have[String(fromMinor(piece, currency))] ?? 0 : Infinity);
  // The fewest pieces that are in the drawer. Tried from the largest down, stepping back when the rest cannot be made.
  let tries = 0;
  const pay = (left: number, at: number): number[] | undefined => { if (!left) return []; if (at >= coins.length || (tries += 1) > 20_000) return undefined; for (let count = Math.min(Math.floor(left / coins[at]!), stock(coins[at]!)); count >= 0; count -= 1) { const rest = pay(left - count * coins[at]!, at + 1); if (rest) return [count, ...rest]; } return undefined; };
  const found = pay(back, 0);
  return { due: fromMinor(due, currency), change: fromMinor(back, currency), pieces: (found ?? []).flatMap((count, index) => (count ? [{ piece: fromMinor(coins[index]!, currency), count }] : [])), ...(found ? {} : { cannot: 'The drawer does not hold the right pieces.' }) };
}

export interface TillEvent { id: string; kind: 'sale' | 'refund' | 'put in' | 'take out'; way?: string; amount: number; why?: string; tax?: number; at?: string }
/** createTill({ opened, by }): one shift at a till. Closing compares what was counted with what must be there, and nothing is changed after it. */
export function createTill(setup: { opened: number; by: string; currency?: string; events?: readonly TillEvent[] }) {
  const events: TillEvent[] = [], small = (amount: number) => toMinor(amount, setup.currency), big = (amount: number) => fromMinor(amount, setup.currency);
  let closed: { by: string } | undefined;
  const sum = (kind: TillEvent['kind'], way?: string) => events.filter((one) => one.kind === kind && (way === undefined || (one.way ?? 'cash') === way)).reduce((all, one) => all + small(one.amount), 0);
  const inDrawer = () => small(setup.opened) + sum('sale', 'cash') - sum('refund', 'cash') + sum('put in') - sum('take out');
  const add = (event: TillEvent): number => {
    if (closed) throw new Error('This shift is closed. Open a new one.');
    const known = events.find((one) => one.id === event.id);
    if (known) { if (known.kind !== event.kind || small(known.amount) !== small(event.amount)) throw new Error(`${event.id} is already written with another amount.`); return big(inDrawer()); }
    if (!(small(event.amount) > 0)) throw new Error('The amount must be more than nothing.');
    if ((event.kind === 'put in' || event.kind === 'take out') && !event.why?.trim()) throw new Error('Say why money is put in or taken out.');
    if ((event.kind === 'take out' || (event.kind === 'refund' && (event.way ?? 'cash') === 'cash')) && small(event.amount) > inDrawer()) throw new Error(`Only ${big(inDrawer())} is in the drawer.`);
    events.push({ ...event });
    return big(inDrawer());
  };
  for (const event of setup.events ?? []) add(event);
  const report = () => {
    const ways = [...new Set(events.filter((one) => one.kind === 'sale' || one.kind === 'refund').map((one) => one.way ?? 'cash'))];
    return { sales: big(sum('sale')), refunds: big(sum('refund')), net: big(sum('sale') - sum('refund')), tax: big(events.reduce((all, one) => all + (one.kind === 'sale' ? 1 : one.kind === 'refund' ? -1 : 0) * small(one.tax ?? 0), 0)), count: events.filter((one) => one.kind === 'sale').length, ways: ways.map((way) => ({ way, amount: big(sum('sale', way) - sum('refund', way)) })), drawer: big(inDrawer()) };
  };
  return {
    add, report, events: () => [...events],
    close(counted: Readonly<Record<string, number>>, by = setup.by) {
      if (closed) throw new Error('This shift is already closed.');
      const now = report(), ways = [...new Set(['cash', ...now.ways.map((one) => one.way), ...Object.keys(counted)])].map((way) => { const expected = way === 'cash' ? now.drawer : now.ways.find((one) => one.way === way)?.amount ?? 0; return { way, expected, counted: counted[way] ?? null, difference: counted[way] === undefined ? null : big(small(counted[way]!) - small(expected)) }; });
      closed = { by };
      return { ...now, by, ways, right: ways.every((one) => one.difference === 0) };
    },
  };
}
/** A receipt as plain text for a narrow printer or a phone. Letters that take two places are counted as two. */
export function receiptText(sale: { shop: string; number: string; at: string; lines: ReadonlyArray<{ name: string; quantity: number; total: number }>; total: number; tax?: number; paid?: ReadonlyArray<{ way: string; amount: number }>; change?: number; foot?: string; currency?: string }, width = 32): string {
  const money = (amount: number) => fromMinor(toMinor(amount, sale.currency), sale.currency).toFixed(currencyPlaces(sale.currency)), places = (text: string) => [...text].reduce((all, letter) => all + (/\p{Mn}/u.test(letter) ? 0 : /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/.test(letter) ? 2 : 1), 0);
  const row = (left: string, right: string) => { const room = width - places(right) - 1, parts: string[] = []; let line = ''; for (const letter of left) { if (places(line + letter) > room) { parts.push(line); line = ''; } line += letter; } return [...parts, `${line}${' '.repeat(Math.max(width - places(line) - places(right), 1))}${right}`].join('\n'); };
  const middle = (text: string) => `${' '.repeat(Math.max(Math.floor((width - places(text)) / 2), 0))}${text}`, rule = '-'.repeat(width);
  return [middle(sale.shop), middle(sale.number), middle(sale.at), rule, ...sale.lines.map((line) => row(`${line.quantity} x ${line.name}`, money(line.total))), rule, row('Total', money(sale.total)), ...(sale.tax === undefined ? [] : [row('Tax in it', money(sale.tax))]), ...(sale.paid ?? []).map((one) => row(one.way, money(one.amount))), ...(sale.change ? [row('Change', money(sale.change))] : []), ...(sale.foot ? [rule, middle(sale.foot)] : [])].join('\n');
}
const currencyPlaces = (currency = 'USD') => String(fromMinor(1, currency)).split('.')[1]?.length ?? 0;
