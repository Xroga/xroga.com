/**
 * Buying well: offers of several suppliers compared with their delivery, how suppliers did, and what will be needed next.
 * Studied in Batch 7 (ERPNext, Odoo); the code is Xroga's own.
 */
import { addDays, daysBetween } from './dates.js';
import { fromMinor, toMinor } from './money.js';

export interface SupplierOffer { supplier: string; item: string; price: number; /** What one unit of the offer's currency is worth. */ rate?: number; /** Cheaper from so many on. */ steps?: ReadonlyArray<{ from: number; price: number }>; least?: number; pack?: number; days?: number }
export interface SupplierTerms { delivery?: number; freeFrom?: number; leastOrder?: number; days?: number }
/** Every way to buy: each supplier alone and the cheapest mix, delivery, packs and smallest orders counted. With up to 12 suppliers every mix is tried. */
export function compareOffers(need: ReadonlyArray<{ item: string; quantity: number }>, offers: readonly SupplierOffer[], terms: Readonly<Record<string, SupplierTerms>> = {}, options: { today?: string; needBy?: string; currency?: string } = {}) {
  const currency = options.currency ?? 'USD', suppliers = [...new Set(offers.map((offer) => offer.supplier))], late: Array<{ supplier: string; item: string; arrives: string }> = [];
  if (!need.length) throw new Error('Say what is needed.');
  if (suppliers.length > 12) throw new Error('At most 12 suppliers can be compared at once. Leave out those that are clearly too dear.');
  const cost = (offer: SupplierOffer, wanted: number) => { let quantity = Math.max(wanted, offer.least ?? 0); if (offer.pack) quantity = Math.ceil(quantity / offer.pack - 1e-9) * offer.pack; const step = [...(offer.steps ?? [])].sort((a, b) => b.from - a.from).find((one) => quantity >= one.from); return { quantity, minor: toMinor(quantity * (step?.price ?? offer.price) * (offer.rate ?? 1), currency) }; };
  const options_ = need.map(({ item, quantity }) => {
    if (!(quantity > 0)) throw new Error(`How many of “${item}” are needed?`);
    return new Map(suppliers.flatMap((supplier) => {
      const found = offers.filter((offer) => offer.supplier === supplier && offer.item === item).flatMap((offer) => { const days = offer.days ?? terms[supplier]?.days; if (options.today && options.needBy && days !== undefined && addDays(options.today, days) > options.needBy) { late.push({ supplier, item, arrives: addDays(options.today, days) }); return []; } return [cost(offer, quantity)]; }).sort((a, b) => a.minor - b.minor)[0];
      return found ? [[supplier, found] as const] : [];
    }));
  });
  const missing = need.filter((_, index) => !options_[index]!.size).map((one) => one.item), buyable = need.map((one, index) => ({ ...one, from: options_[index]! })).filter((one) => one.from.size);
  const buy = (chosen: readonly string[]) => {
    const goods = new Map<string, number>(), lines: Array<{ item: string; supplier: string; quantity: number; cost: number; extra?: number }> = [], without: string[] = [];
    for (const one of buyable) { const best = chosen.filter((supplier) => one.from.has(supplier)).sort((a, b) => one.from.get(a)!.minor - one.from.get(b)!.minor)[0]; if (!best) { without.push(one.item); continue; } const found = one.from.get(best)!; goods.set(best, (goods.get(best) ?? 0) + found.minor); lines.push({ item: one.item, supplier: best, quantity: found.quantity, cost: fromMinor(found.minor, currency), ...(found.quantity > one.quantity ? { extra: Number((found.quantity - one.quantity).toFixed(6)) } : {}) }); }
    let total = 0, delivery = 0; const small: string[] = [];
    for (const [supplier, minor] of goods) { const term = terms[supplier]; total += minor; if (term?.delivery && !(term.freeFrom !== undefined && minor >= toMinor(term.freeFrom, currency))) delivery += toMinor(term.delivery, currency); if (term?.leastOrder !== undefined && minor < toMinor(term.leastOrder, currency)) small.push(supplier); }
    return { suppliers: [...goods.keys()], minor: total + delivery, total: fromMinor(total + delivery, currency), goods: fromMinor(total, currency), delivery: fromMinor(delivery, currency), lines, without, small };
  };
  const alone = suppliers.map((supplier) => buy([supplier])).filter((one) => one.lines.length).sort((a, b) => a.without.length - b.without.length || a.small.length - b.small.length || a.minor - b.minor);
  let best: ReturnType<typeof buy> | undefined;
  if (buyable.length) for (let mix = 1; mix < 1 << suppliers.length; mix += 1) { const one = buy(suppliers.filter((_, index) => mix & (1 << index))); if (!one.without.length && !one.small.length && (!best || one.minor < best.minor || (one.minor === best.minor && one.suppliers.length < best.suppliers.length))) best = one; }
  const show = ({ minor: _, small, without, ...one }: ReturnType<typeof buy>) => ({ ...one, ...(without.length ? { without } : {}), ...(small.length ? { belowSmallestOrder: small } : {}) }), whole = alone.find((one) => !one.without.length && !one.small.length);
  // Goods worth less than the delivery that would fall away: taking them costs less than paying for carriage.
  const nearlyFree = (best?.suppliers ?? []).flatMap((supplier) => { const term = terms[supplier]; if (!term?.delivery || term.freeFrom === undefined) return []; const short = toMinor(term.freeFrom, currency) - toMinor(best!.lines.filter((line) => line.supplier === supplier).reduce((sum, line) => sum + line.cost, 0), currency), fee = toMinor(term.delivery, currency); return short > 0 && short < fee ? [{ supplier, buyMore: fromMinor(short, currency), saves: fromMinor(fee - short, currency) }] : []; });
  return { ...(nearlyFree.length ? { nearlyFree } : {}), best: best ? show(best) : null, alone: alone.map(show), ...(best && whole ? { savedByMixing: fromMinor(whole.minor - best.minor, currency) } : {}), notOffered: missing, tooLate: late, note: 'Each item is bought where it is cheapest among the suppliers of a mix; buying more only to reach free delivery or a smallest order is not tried.' };
}

export interface SupplierScore { supplier: string; deliveries: number; score: number | null; onTime: number | null; complete: number | null; quality: number | null; price: number | null; late: number; averageDaysLate: number; few?: boolean }
/** How suppliers did, from their deliveries. Weights add up to 100; a part nobody recorded is left out and its weight shared by the rest. */
export function supplierScores(deliveries: ReadonlyArray<{ supplier: string; due?: string; came?: string; ordered?: number; received?: number; faulty?: number; agreed?: number; charged?: number }>, today: string, weights: { onTime?: number; complete?: number; quality?: number; price?: number } = { onTime: 40, complete: 20, quality: 30, price: 10 }): SupplierScore[] {
  const sum = Object.values(weights).reduce((a, b) => a + (b ?? 0), 0); if (Math.abs(sum - 100) > 0.01) throw new Error(`The weights add up to ${sum}, not 100.`);
  return [...new Set(deliveries.map((one) => one.supplier))].map((supplier) => {
    const mine = deliveries.filter((one) => one.supplier === supplier), share = (list: typeof mine, value: (one: (typeof mine)[number]) => number) => (list.length ? list.reduce((total, one) => total + value(one), 0) / list.length : undefined);
    // An order that is late and has not come counts as late already; one not yet due counts nowhere.
    const timed = mine.filter((one) => one.due && (one.came || one.due < today)), parts: Record<string, number | undefined> = { onTime: share(timed, (one) => (one.came && one.came <= one.due! ? 1 : 0)), complete: share(mine.filter((one) => one.ordered && one.received !== undefined), (one) => Math.min(one.received! / one.ordered!, 1)), quality: share(mine.filter((one) => one.received && one.faulty !== undefined), (one) => Math.max(1 - one.faulty! / one.received!, 0)), price: share(mine.filter((one) => one.agreed && one.charged !== undefined), (one) => Math.min(one.agreed! / Math.max(one.charged!, 1e-9), 1)) };
    const known = Object.entries(weights).filter(([name, weight]) => weight && parts[name] !== undefined), weight = known.reduce((total, [, one]) => total + one!, 0), score = weight ? known.reduce((total, [name, one]) => total + parts[name]! * one!, 0) / weight * 100 : null, lateDays = timed.map((one) => Math.max(daysBetween(one.due!, one.came ?? today), 0)).filter(Boolean);
    return { supplier, deliveries: mine.length, score: score === null ? null : Number(score.toFixed(1)), ...(Object.fromEntries(Object.entries(parts).map(([name, value]) => [name, value === undefined ? null : Number((value * 100).toFixed(1))])) as Pick<SupplierScore, 'onTime' | 'complete' | 'quality' | 'price'>), late: lateDays.length, averageDaysLate: lateDays.length ? Number((lateDays.reduce((a, b) => a + b, 0) / lateDays.length).toFixed(1)) : 0, ...(mine.length < 5 ? { few: true } : {}) };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

type Way = { name: string; run(values: readonly number[], ahead: number): number[] };
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / (values.length || 1);
/** Smoothing with a level, a trend that fades, and a season that repeats; the best of a few settings on the values it was given. */
function smooth(values: readonly number[], ahead: number, season: number): number[] {
  let best: { error: number; ahead: number[] } | undefined;
  const cycles = season > 1 ? Math.floor(values.length / season) : 0, base = season > 1 ? Array.from({ length: season }, (_, index) => mean(Array.from({ length: cycles }, (_, cycle) => values[cycle * season + index]! - mean(values.slice(cycle * season, (cycle + 1) * season))))) : [0];
  for (const a of [0.1, 0.2, 0.3, 0.5, 0.8]) for (const b of [0, 0.1, 0.3]) for (const c of season > 1 ? [0.1, 0.3] : [0]) {
    const period = season > 1 ? season : 1, turn = [...base]; let level = values[0]! - turn[0]!, trend = 0, error = 0;
    values.forEach((value, index) => { const at = index % period, guess = level + 0.9 * trend + turn[at]!; if (index) error += (value - guess) ** 2; const before = level; level = a * (value - turn[at]!) + (1 - a) * (level + 0.9 * trend); trend = b * (level - before) + (1 - b) * 0.9 * trend; turn[at] = c * (value - level) + (1 - c) * turn[at]!; });
    if (!best || error < best.error - 1e-9) { let step = 0, sum = level; best = { error, ahead: Array.from({ length: ahead }, (_, index) => { step = 0.9 ** (index + 1); sum += step * trend; return sum + turn[(values.length + index) % period]!; }) }; }
  }
  return best!.ahead;
}
/**
 * What comes next in a row of numbers, one for each day, week or month. Several ways are tried on the end of the row,
 * which they are not shown, and the one that was closest is used; so the error it reports is one that was really made.
 * `season` is how many steps until it repeats: 7 for days, 12 for months.
 */
export function predictNext(values: readonly number[], ahead = 3, options: { season?: number; whole?: boolean; allowNegative?: boolean } = {}) {
  if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) throw new Error('Every value must be a number. Write 0 where there was nothing.');
  if (values.length < 6) throw new Error('At least 6 values are needed; from fewer nothing can be told.');
  if (!(ahead >= 1 && ahead <= 366)) throw new Error('Ask for 1 to 366 steps ahead.');
  const season = options.season && options.season > 1 && values.length >= options.season * 2 ? options.season : 1;
  const ways: Way[] = [
    { name: 'the last value again', run: (seen, count) => Array<number>(count).fill(seen.at(-1)!) }, { name: 'the average of the last few', run: (seen, count) => Array<number>(count).fill(mean(seen.slice(-Math.max(3, season)))) },
    { name: 'smoothing with a trend', run: (seen, count) => smooth(seen, count, 1) }, ...(season > 1 ? [{ name: 'the same as one season before', run: (seen: readonly number[], count: number) => Array.from({ length: count }, (_, index) => seen[seen.length - season + index % season]!) }, { name: 'smoothing with a trend and a season', run: (seen: readonly number[], count: number) => smooth(seen, count, seen.length >= season * 2 ? season : 1) }] : []),
  ];
  const tests = Math.min(12, Math.max(3, values.length - Math.max(season * 2, 4))), clean = (value: number) => { const low = options.allowNegative || values.some((one) => one < 0) ? value : Math.max(value, 0); return options.whole ? Math.round(low) : Number(low.toPrecision(6)); };
  const tried = ways.map((way) => { const misses: number[] = []; for (let back = tests; back >= 1; back -= 1) { const seen = values.slice(0, -back); if (seen.length >= 3) misses.push(values[values.length - back]! - way.run(seen, 1)[0]!); } return { way, misses, error: mean(misses.map(Math.abs)) }; }).sort((a, b) => a.error - b.error);
  const best = tried[0]!, spread = Math.sqrt(mean(best.misses.map((one) => one ** 2))), size = mean(values.slice(-tests).map(Math.abs));
  // How far off it may be grows with the distance; this is the usual range, not a promise.
  const next = best.way.run(values, ahead).map((value, index) => ({ step: index + 1, value: clean(value), from: clean(value - 1.64 * spread * Math.sqrt(index + 1)), to: clean(value + 1.64 * spread * Math.sqrt(index + 1)) }));
  return { way: best.way.name, next, total: Number(next.reduce((sum, one) => sum + one.value, 0).toPrecision(8)), averageMiss: Number(best.error.toPrecision(4)), ...(size ? { missPercent: Number((best.error / size * 100).toFixed(1)) } : {}), testedOn: best.misses.length, others: tried.slice(1).map((one) => ({ way: one.way.name, averageMiss: Number(one.error.toPrecision(4)) })), ...(options.season && season === 1 ? { note: `Fewer than two whole seasons of ${options.season}, so no season was looked for.` } : {}) };
}
