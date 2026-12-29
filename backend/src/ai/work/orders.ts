/**
 * What a shop decides on its server: what a cart costs with its offers, what state an order is really in, where goods
 * are sent from, and how much may be given back. Studied in Batch 7 (Medusa, Saleor, Vendure); the code is Xroga's own.
 */
import { fromMinor, roundWhole, shareOut, toMinor } from './money.js';

export interface CartLine { id: string; product: string; price: number; quantity: number; tags?: readonly string[] }
export interface Offer {
  id: string; name?: string; code?: string; kind: 'percent' | 'amount' | 'buy-get' | 'free-delivery'; value?: number;
  /** Lines it is for, by product or tag; left out it is for the whole cart. */
  products?: readonly string[]; tags?: readonly string[];
  /** 'each' takes an amount off every piece, 'all' takes it once and shares it. */
  per?: 'each' | 'all'; buy?: number; get?: number; getPercent?: number;
  least?: number; leastItems?: number; mostPieces?: number; from?: string; until?: string; uses?: number; used?: number; perCustomer?: number; usedByCustomer?: number; budget?: number; spent?: number; alone?: boolean; order?: number;
}
export interface PricedCart { currency: string; lines: Array<{ id: string; price: number; quantity: number; full: number; discount: number; total: number; offers: string[] }>; subtotal: number; discount: number; delivery: number; total: number; used: Array<{ id: string; amount: number }>; refused: Array<{ id: string; why: string }> }
/**
 * What a cart comes to. Offers with a code count only when it was typed. An offer marked `alone` is used by itself, when
 * that is cheaper for the buyer than all the others together. No line goes below zero, and each refused offer says why.
 */
export function priceCart(lines: readonly CartLine[], options: { offers?: readonly Offer[]; codes?: readonly string[]; now?: string; delivery?: number; currency?: string } = {}): PricedCart {
  const currency = options.currency ?? 'USD', money = (minor: number) => fromMinor(minor, currency), codes = (options.codes ?? []).map((code) => code.trim().toLowerCase()).filter(Boolean), now = options.now ?? '';
  for (const line of lines) if (!(line.quantity > 0) || !Number.isInteger(line.quantity) || !(line.price >= 0)) throw new Error(`“${line.id}” needs a whole quantity above zero and a price of zero or more.`);
  const full = lines.map((line) => toMinor(line.price, currency) * line.quantity), whole = full.reduce((a, b) => a + b, 0), pieces = lines.reduce((sum, line) => sum + line.quantity, 0), refused: PricedCart['refused'] = [], fit: Offer[] = [];
  for (const offer of options.offers ?? []) {
    const typed = !offer.code || codes.includes(offer.code.toLowerCase());
    if (!typed) continue;
    const why = offer.from && now && now < offer.from ? `It starts on ${offer.from}.` : offer.until && now && now > offer.until ? `It ended on ${offer.until}.` : offer.uses !== undefined && (offer.used ?? 0) >= offer.uses ? 'It has been used up.' : offer.perCustomer !== undefined && (offer.usedByCustomer ?? 0) >= offer.perCustomer ? 'This customer has already used it.' : offer.budget !== undefined && (offer.spent ?? 0) >= offer.budget ? 'It has been used up.' : offer.least !== undefined && whole < toMinor(offer.least, currency) ? `It needs an order of ${offer.least} ${currency} or more.` : offer.leastItems !== undefined && pieces < offer.leastItems ? `It needs ${offer.leastItems} items or more.` : !lines.some((line) => fits(offer, line)) ? 'Nothing in the cart is part of it.' : '';
    if (why) refused.push({ id: offer.id, why }); else fit.push(offer);
  }
  for (const code of codes) if (!(options.offers ?? []).some((offer) => offer.code?.toLowerCase() === code)) refused.push({ id: code, why: 'This code does not exist.' });
  const use = (offers: readonly Offer[]) => {
    const left = [...full], by = lines.map(() => [] as string[]), used: PricedCart['used'] = [];
    let delivery = toMinor(options.delivery ?? 0, currency);
    for (const offer of [...offers].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const value = offer.value ?? 0;
      let off = lines.map(() => 0);
      if (offer.kind === 'free-delivery') { if (delivery) used.push({ id: offer.id, amount: money(delivery) }); delivery = 0; continue; }
      if (!(value >= 0) || (offer.kind === 'percent' && value > 100)) throw new Error(`The value of offer “${offer.id}” is not right.`);
      const on = lines.map((line, index) => (fits(offer, line) ? index : -1)).filter((index) => index >= 0 && left[index]! > 0);
      if (offer.kind === 'buy-get') {
        const buy = Math.trunc(offer.buy ?? 1), get = Math.trunc(offer.get ?? 1);
        if (buy < 1 || get < 1) throw new Error(`Offer “${offer.id}” needs whole numbers to buy and to get.`);
        // The dearest pieces are the bought ones and the cheapest the free ones, however the cart is ordered.
        const units = on.reduce((sum, index) => sum + lines[index]!.quantity, 0);
        let free = Math.min(Math.floor(units / (buy + get)) * get, offer.mostPieces ?? Infinity);
        for (const index of [...on].sort((a, b) => left[a]! / lines[a]!.quantity - left[b]! / lines[b]!.quantity)) { const take = Math.min(free, lines[index]!.quantity); off[index] = roundWhole((left[index]! / lines[index]!.quantity) * take * (offer.getPercent ?? 100) / 100); free -= take; if (!free) break; }
      } else {
        let most = offer.mostPieces ?? Infinity;
        const part = on.map((index) => { const take = Math.min(most, lines[index]!.quantity); most -= take; return { index, take, worth: (left[index]! / lines[index]!.quantity) * take }; });
        if (offer.kind === 'percent') for (const one of part) off[one.index] = roundWhole(one.worth * value / 100);
        else if (offer.per === 'each') for (const one of part) off[one.index] = Math.min(toMinor(value, currency) * one.take, roundWhole(one.worth));
        else { const all = part.reduce((sum, one) => sum + roundWhole(one.worth), 0), shares = shareOut(Math.min(toMinor(value, currency), all), part.map((one) => one.worth)); part.forEach((one, place) => { off[one.index] = shares[place]!; }); }
      }
      let sum = off.reduce((a, b) => a + b, 0);
      if (offer.budget !== undefined) { const rest = Math.max(toMinor(offer.budget, currency) - toMinor(offer.spent ?? 0, currency), 0); if (sum > rest) { off = shareOut(rest, off); sum = rest; } }
      off.forEach((value2, index) => { const take = Math.min(value2, left[index]!); left[index]! -= take; if (take) by[index]!.push(offer.id); });
      if (sum) used.push({ id: offer.id, amount: money(sum) });
    }
    return { left, by, used, delivery, total: left.reduce((a, b) => a + b, 0) + delivery };
  };
  const together = fit.filter((offer) => !offer.alone), choices = [use(together), ...fit.filter((offer) => offer.alone).map((offer) => use([offer]))], best = choices.reduce((a, b) => (b.total < a.total ? b : a));
  for (const offer of fit) if (!best.used.some((one) => one.id === offer.id) && choices.length > 1) refused.push({ id: offer.id, why: 'Another offer is better for you and the two do not go together.' });
  return { currency, lines: lines.map((line, index) => ({ id: line.id, price: line.price, quantity: line.quantity, full: money(full[index]!), discount: money(full[index]! - best.left[index]!), total: money(best.left[index]!), offers: best.by[index]! })), subtotal: money(whole), discount: money(whole - best.left.reduce((a, b) => a + b, 0)), delivery: money(best.delivery), total: money(best.total), used: best.used, refused };
}
const fits = (offer: Offer, line: CartLine): boolean => (!offer.products?.length && !offer.tags?.length) || Boolean(offer.products?.includes(line.product)) || Boolean(line.tags?.some((tag) => offer.tags?.includes(tag)));

export type OrderEvent =
  | { id: string; kind: 'authorised' | 'captured' | 'refunded'; amount: number; payment?: string }
  | { id: string; kind: 'payment failed' | 'cancelled' }
  | { id: string; kind: 'sent' | 'delivered' | 'returned'; lines: Readonly<Record<string, number>>; parcel?: string };
export interface OrderState { payment: 'unpaid' | 'authorised' | 'part paid' | 'paid' | 'part refunded' | 'refunded'; delivery: 'waiting' | 'part sent' | 'sent' | 'part delivered' | 'delivered' | 'part returned' | 'returned'; cancelled: boolean; authorised: number; captured: number; refunded: number; toPay: number; mayRefund: number; toSend: Record<string, number>; may: string[] }
/**
 * createOrder({ total, currency, lines, events }): the state is worked out from what happened and never typed in, so the
 * two cannot disagree. add() refuses what cannot be: more refunded than was paid, more sent than was ordered. The same
 * event id counts once, which makes a payment provider's repeated message harmless.
 */
export function createOrder(setup: { total: number; currency?: string; lines: ReadonlyArray<{ id: string; quantity: number }>; events?: readonly OrderEvent[] }) {
  const currency = setup.currency ?? 'USD', total = toMinor(setup.total, currency), events: OrderEvent[] = [], ids = new Map<string, string>();
  const sum = (kind: string) => events.reduce((all, event) => all + (event.kind === kind && 'amount' in event ? toMinor(event.amount, currency) : 0), 0);
  const units = (kind: string, line: string) => events.reduce((all, event) => all + (event.kind === kind && 'lines' in event ? event.lines[line] ?? 0 : 0), 0);
  const cancelled = () => events.some((event) => event.kind === 'cancelled');
  const state = (): OrderState => {
    const authorised = sum('authorised'), captured = sum('captured'), refunded = sum('refunded'), ordered = setup.lines.reduce((all, line) => all + line.quantity, 0), of = (kind: string) => setup.lines.reduce((all, line) => all + units(kind, line.id), 0);
    const sent = of('sent'), delivered = of('delivered'), returned = of('returned'), toSend = Object.fromEntries(setup.lines.map((line) => [line.id, cancelled() ? 0 : line.quantity - units('sent', line.id)] as const).filter(([, left]) => left > 0));
    const payment = refunded > 0 ? (refunded >= captured ? 'refunded' : 'part refunded') : captured >= total ? 'paid' : captured > 0 ? 'part paid' : authorised > 0 ? 'authorised' : 'unpaid';
    const delivery = returned > 0 ? (returned >= sent ? 'returned' : 'part returned') : delivered > 0 ? (delivered >= ordered ? 'delivered' : 'part delivered') : sent > 0 ? (sent >= ordered ? 'sent' : 'part sent') : 'waiting';
    const may = [...(!cancelled() && captured < total ? ['pay'] : []), ...(!cancelled() && Object.keys(toSend).length && (captured >= total || authorised >= total) ? ['send'] : []), ...(captured > refunded ? ['refund'] : []), ...(sent > returned ? ['return'] : []), ...(!cancelled() && !sent ? ['cancel'] : [])];
    return { payment, delivery, cancelled: cancelled(), authorised: fromMinor(authorised, currency), captured: fromMinor(captured, currency), refunded: fromMinor(refunded, currency), toPay: fromMinor(cancelled() ? 0 : Math.max(total - captured, 0), currency), mayRefund: fromMinor(captured - refunded, currency), toSend, may };
  };
  const add = (event: OrderEvent): OrderState => {
    const text = JSON.stringify(event), before = ids.get(event.id);
    if (before !== undefined) { if (before === text) return state(); throw new Error(`Event ${event.id} was already kept with other figures.`); }
    if ('amount' in event) {
      const amount = toMinor(event.amount, currency);
      if (!(amount > 0)) throw new Error('An amount must be above zero.');
      if (event.kind === 'refunded' && amount > sum('captured') - sum('refunded')) throw new Error(`At most ${fromMinor(sum('captured') - sum('refunded'), currency)} ${currency} can be given back.`);
      if (event.kind === 'captured' && sum('captured') + amount > total) throw new Error('That is more than the order comes to.');
    }
    if ('lines' in event) for (const [line, count] of Object.entries(event.lines)) {
      const one = setup.lines.find((known) => known.id === line);
      if (!one) throw new Error(`“${line}” is not in this order.`);
      const most = event.kind === 'sent' ? one.quantity - units('sent', line) : event.kind === 'delivered' ? units('sent', line) - units('delivered', line) : units('sent', line) - units('returned', line);
      if (!Number.isInteger(count) || count < 1 || count > most) throw new Error(`At most ${most} of “${line}” can be ${event.kind} now.`);
      if (event.kind === 'sent' && cancelled()) throw new Error('This order was cancelled.');
    }
    if (event.kind === 'cancelled' && events.some((one) => one.kind === 'sent')) throw new Error('Part of it has been sent, so it can only be returned.');
    events.push(JSON.parse(text) as OrderEvent); ids.set(event.id, text);
    return state();
  };
  setup.events?.forEach(add);
  return { add, state, events: () => events.map((event) => ({ ...event })) };
}
/** Which places send which goods, with as few parcels as can be. `places` in order of liking; what nobody has is listed as missing. */
export function sendFrom(lines: ReadonlyArray<{ product: string; quantity: number }>, places: ReadonlyArray<{ id: string; stock: Readonly<Record<string, number>> }>) {
  const left = new Map<string, number>(), stock = places.map((place) => ({ id: place.id, stock: { ...place.stock } })), parcels: Array<{ place: string; items: Record<string, number> }> = [];
  for (const line of lines) left.set(line.product, (left.get(line.product) ?? 0) + line.quantity);
  const has = (place: (typeof stock)[number], product: string) => Math.max(place.stock[product] ?? 0, 0);
  while ([...left.values()].some((value) => value > 0)) {
    const next = stock.map((place) => ({ place, covers: [...left].reduce((sum, [product, need]) => sum + Math.min(need, has(place, product)), 0) })).reduce<{ place: (typeof stock)[number]; covers: number } | undefined>((best, one) => (one.covers > (best?.covers ?? 0) ? one : best), undefined);
    if (!next) break;
    const items: Record<string, number> = {};
    for (const [product, need] of left) { const take = Math.min(need, has(next.place, product)); if (take > 0) { items[product] = take; left.set(product, need - take); next.place.stock[product] = has(next.place, product) - take; } }
    parcels.push({ place: next.place.id, items });
  }
  return { parcels, missing: Object.fromEntries([...left].filter(([, value]) => value > 0)) };
}
/** The delivery ways a cart may use, cheapest first. A rate has a base price, and optionally a price for each kilogram, limits and a sum from which it is free. */
export function deliveryWays(cart: { country: string; weight?: number; total: number }, rates: ReadonlyArray<{ id: string; name?: string; price: number; perKg?: number; countries?: readonly string[]; not?: readonly string[]; mostKg?: number; freeFrom?: number; days?: readonly [number, number] }>, currency = 'USD') {
  const weight = cart.weight ?? 0, country = cart.country.toUpperCase();
  return rates.filter((rate) => (!rate.countries || rate.countries.includes(country)) && !rate.not?.includes(country) && (rate.mostKg === undefined || weight <= rate.mostKg)).map((rate) => ({ id: rate.id, name: rate.name ?? rate.id, price: rate.freeFrom !== undefined && cart.total >= rate.freeFrom ? 0 : fromMinor(toMinor(rate.price + (rate.perKg ?? 0) * weight, currency), currency), ...(rate.days ? { days: rate.days } : {}) })).sort((a, b) => a.price - b.price);
}

const sameChoice = (line: { product: string; choice?: unknown }) => JSON.stringify([line.product, line.choice ?? null]);
export interface HeldLine { product: string; quantity: number; price?: number; /** Colour, size or an engraving: only lines with the same choice are one line. */ choice?: Readonly<Record<string, unknown>> }
/**
 * The basket filled before signing in and the one saved in the account, as one. 'newest' takes the number wanted just now,
 * 'sum' adds both, 'larger' keeps the larger. Do it once at sign-in and empty the guest basket in the same step.
 */
export function joinBaskets(saved: readonly HeldLine[], guest: readonly HeldLine[], how: 'newest' | 'sum' | 'larger' = 'newest', most = 999): HeldLine[] {
  const out = new Map<string, HeldLine>();
  for (const line of saved) { const key = sameChoice(line), held = out.get(key); out.set(key, held ? { ...held, quantity: held.quantity + line.quantity } : { ...line }); }
  const now = new Map<string, HeldLine>(); for (const line of guest) { const key = sameChoice(line), held = now.get(key); now.set(key, held ? { ...held, quantity: held.quantity + line.quantity } : { ...line }); }
  for (const [key, line] of now) { const held = out.get(key); out.set(key, held ? { ...held, ...line, quantity: how === 'sum' ? held.quantity + line.quantity : how === 'larger' ? Math.max(held.quantity, line.quantity) : line.quantity } : line); }
  return [...out.values()].map((line) => ({ ...line, quantity: Math.min(line.quantity, most) })).filter((line) => line.quantity > 0);
}
/** What changed since a basket was filled: other prices, too little left, no longer sold. Ask it when the basket is opened and again before paying, and let the buyer agree to a higher price. */
export function checkBasket(lines: readonly HeldLine[], now: Readonly<Record<string, { price: number; left?: number; gone?: boolean; most?: number }>>) {
  const changes: Array<{ product: string; is: 'gone' | 'sold out' | 'fewer' | 'dearer' | 'cheaper'; before?: number; now?: number }> = [], used = new Map<string, number>();
  const kept = lines.flatMap((line): HeldLine[] => {
    const at = Object.hasOwn(now, line.product) ? now[line.product]! : undefined; if (!at || at.gone) { changes.push({ product: line.product, is: 'gone' }); return []; }
    // Two lines of one product, red and blue, share what is left.
    const room = Math.min(at.left ?? Infinity, at.most ?? Infinity) - (used.get(line.product) ?? 0), quantity = Math.min(line.quantity, Math.max(room, 0)); used.set(line.product, (used.get(line.product) ?? 0) + quantity);
    if (quantity < line.quantity) changes.push(quantity ? { product: line.product, is: 'fewer', before: line.quantity, now: quantity } : { product: line.product, is: 'sold out' });
    if (quantity && line.price !== undefined && line.price !== at.price) changes.push({ product: line.product, is: at.price > line.price ? 'dearer' : 'cheaper', before: line.price, now: at.price });
    return quantity ? [{ ...line, quantity, price: at.price }] : [];
  });
  return { lines: kept, changes, mustAsk: changes.some((one) => one.is !== 'cheaper') };
}
/** One order of a marketplace as one order for each seller: goods, a discount on the whole, delivery and the marketplace's part, adding up to what was paid. */
export function splitBySeller(order: { lines: ReadonlyArray<{ id: string; seller: string; total: number }>; discount?: number; /** Who gives the discount. */ discountBy?: 'sellers' | 'market'; delivery?: Readonly<Record<string, number>>; currency?: string }, fees: { percent: number; fixed?: number; onDelivery?: boolean; sellers?: Readonly<Record<string, { percent?: number; fixed?: number }>> }) {
  const currency = order.currency ?? 'USD', sellers = [...new Set(order.lines.map((line) => line.seller))], goods = sellers.map((seller) => order.lines.filter((line) => line.seller === seller).reduce((sum, line) => sum + toMinor(line.total, currency), 0)), all = goods.reduce((a, b) => a + b, 0), discount = toMinor(order.discount ?? 0, currency);
  if (discount < 0 || discount > all) throw new Error('The discount cannot be larger than the goods.');
  const stray = Object.keys(order.delivery ?? {}).find((one) => !sellers.includes(one)); if (stray) throw new Error(`“${stray}” sells nothing in this order.`);
  const off = shareOut(discount, goods);
  const orders = sellers.map((seller, index) => {
    const delivery = toMinor(order.delivery?.[seller] ?? 0, currency), sold = goods[index]! - off[index]!, own = fees.sellers?.[seller], base = (order.discountBy === 'market' ? goods[index]! : sold) + (fees.onDelivery ? delivery : 0), earns = (order.discountBy === 'market' ? goods[index]! : sold) + delivery, fee = Math.min(roundWhole(base * (own?.percent ?? fees.percent) / 100) + toMinor(own?.fixed ?? fees.fixed ?? 0, currency), earns);
    return { seller, lines: order.lines.filter((line) => line.seller === seller).map((line) => line.id), goods: fromMinor(goods[index]!, currency), discount: fromMinor(off[index]!, currency), delivery: fromMinor(delivery, currency), buyerPays: fromMinor(sold + delivery, currency), fee: fromMinor(fee, currency), sellerGets: fromMinor(earns - fee, currency), minor: { pays: sold + delivery, gets: earns - fee } };
  });
  const paid = orders.reduce((sum, one) => sum + one.minor.pays, 0), gets = orders.reduce((sum, one) => sum + one.minor.gets, 0);
  return { orders: orders.map(({ minor: _, ...one }) => one), paid: fromMinor(paid, currency), marketKeeps: fromMinor(paid - gets, currency) };
}
