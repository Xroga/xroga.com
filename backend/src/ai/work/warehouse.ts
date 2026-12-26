/**
 * The work in a store room: units that convert, barcodes, where goods go, the order to collect them in, parcels, and
 * checking quality from a sample. Studied in Batch 7 (Odoo, ERPNext, Vendure); the code is Xroga's own.
 */
import { dayNumber, monthEnd } from './dates.js';

const near = (value: number, places = 6) => Number(value.toFixed(places)) || 0;
/** `units` says what one of each is worth in another: { box: [12, "piece"], pallet: [40, "box"] }. */
export type Units = Readonly<Record<string, readonly [number, string]>>;
export function convertUnits(amount: number, from: string, to: string, units: Units, whole?: 'up' | 'down'): number {
  const base = (unit: string): [number, string] => { let worth = 1, at = unit; const seen = new Set<string>(); while (units[at]) { if (seen.has(at)) throw new Error(`The units run in a circle at “${at}”.`); seen.add(at); const [much, next] = units[at]!; if (!(much > 0)) throw new Error(`One ${at} must be worth more than nothing.`); worth *= much; at = next; } return [worth, at]; };
  const [a, one] = base(from), [b, other] = base(to);
  if (one !== other) throw new Error(`“${from}” cannot be turned into “${to}”: nothing joins them.`);
  const made = Number((amount * a / b).toPrecision(12));
  return whole === 'up' ? Math.ceil(made) : whole === 'down' ? Math.floor(made) : near(made);
}

/** The check digit of an EAN, UPC, GTIN or SSCC number. */
export function checkDigit(digits: string): number { return (10 - [...digits].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0) % 10) % 10; }
const GS1: Readonly<Record<string, readonly [string, number, boolean?]>> = { '00': ['parcel', 18], '01': ['product', 14], '02': ['inside', 14], '10': ['batch', 20, true], '11': ['made', 6], '13': ['packed', 6], '15': ['bestBefore', 6], '17': ['expires', 6], '20': ['variant', 2], '21': ['serial', 20, true], '30': ['count', 8, true], '37': ['units', 8, true], '400': ['order', 30, true], '410': ['shipTo', 13], '414': ['place', 13] };
/** Reads what a scanner gives: a plain product number, or a GS1 label with batch, serial, dates and weight. */
export function readBarcode(scan: string): { kind: 'product' | 'gs1' | 'text'; right: boolean; [part: string]: unknown } {
  const text = scan.trim().replace(/^\](?:C1|d2|Q3|e0)/, ''), flat = text.replace(/[\s-]/g, '');
  if (/^(?:\d{8}|\d{12,14})$/.test(flat)) return { kind: 'product', right: checkDigit(flat.slice(0, -1)) === Number(flat.at(-1)), number: flat, product: flat.padStart(14, '0') };
  const human = /^\(\d{2,4}\)/.test(text), out: Record<string, unknown> = {}, problems: string[] = [];
  const day = (value: string) => { const year = Number(value.slice(0, 2)), date = `${year > 50 && year - new Date().getUTCFullYear() % 100 > 50 ? 19 : 20}${value.slice(0, 2)}-${value.slice(2, 4)}`; try { const made = value.endsWith('00') ? monthEnd(`${date}-01`) : `${date}-${value.slice(4)}`; dayNumber(made); return made; } catch { problems.push(`${value} is not a date`); return value; } };
  let rest = text.replace(/^\x1d/, '');
  while (rest) {
    const mark = human ? /^\((\d{2,4})\)([^(]*)/.exec(rest) : undefined, weight = /^(?:\(?)(3[1-2]\d[0-5])/.exec(rest), code = human ? mark?.[1] : weight?.[1] ?? Object.keys(GS1).find((one) => rest.startsWith(one));
    if (!code) return { kind: 'text', right: false, text: scan };
    const known: readonly [string, number, boolean?] | undefined = /^3[1-2]\d[0-5]$/.test(code) ? [code.startsWith('310') ? 'kilograms' : code.startsWith('320') ? 'pounds' : `measure${code.slice(0, 3)}`, 6] : GS1[code];
    if (!known) return { kind: 'text', right: false, text: scan };
    const after = human ? mark![2]!.trim() : rest.slice(code.length), end = human ? after.length : known[2] ? (after.indexOf('\x1d') < 0 ? after.length : after.indexOf('\x1d')) : known[1], value = after.slice(0, end);
    if (!value || value.length > known[1] || (!known[2] && value.length !== known[1])) problems.push(`the ${known[0]} has the wrong length`);
    out[known[0]] = ['11', '13', '15', '17'].includes(code) ? day(value) : /^3[1-2]/.test(code) ? near(Number(value) / 10 ** Number(code[3])) : ['30', '37'].includes(code) ? Number(value) : value;
    if (['00', '01', '02', '410', '414'].includes(code) && checkDigit(value.slice(0, -1)) !== Number(value.at(-1))) problems.push(`the check digit of the ${known[0]} is wrong`);
    rest = human ? rest.slice(mark![0].length) : after.slice(end).replace(/^\x1d/, '');
  }
  return Object.keys(out).length ? { kind: 'gs1', right: !problems.length, ...out, ...(problems.length ? { problems } : {}) } : { kind: 'text', right: false, text: scan };
}

export interface Place { id: string; room?: number; for?: readonly string[]; order?: number; holds?: Readonly<Record<string, number>> }
/** Where arriving goods go: the place set for them first, then where they already lie, then any free one, never more than fits. */
export function putAway(goods: ReadonlyArray<{ item: string; quantity: number; size?: number }>, places: readonly Place[]) {
  const free = new Map(places.map((place) => [place.id, (place.room ?? Infinity) - Object.values(place.holds ?? {}).reduce((a, b) => a + b, 0)])), moves: Array<{ item: string; place: string; quantity: number }> = [], left: Array<{ item: string; quantity: number }> = [];
  for (const good of goods) {
    let rest = good.quantity; const size = good.size ?? 1;
    const fit = places.filter((place) => !place.for?.length || place.for.includes(good.item)).sort((a, b) => Number(Boolean(b.for?.length)) - Number(Boolean(a.for?.length)) || Number(Boolean(b.holds?.[good.item])) - Number(Boolean(a.holds?.[good.item])) || (a.order ?? 0) - (b.order ?? 0));
    for (const place of fit) { const take = Math.min(rest, Math.floor(near(free.get(place.id)! / size))); if (take <= 0) continue; free.set(place.id, free.get(place.id)! - take * size); moves.push({ item: good.item, place: place.id, quantity: take }); rest = near(rest - take); if (!rest) break; }
    if (rest) left.push({ item: good.item, quantity: rest });
  }
  return { moves, left };
}
/** One walk that collects for many orders: what runs out first is taken first, in the order of the shelves, each piece marked with its order. */
export function pickList(orders: ReadonlyArray<{ id: string; lines: ReadonlyArray<{ item: string; quantity: number }> }>, stock: ReadonlyArray<{ item: string; place: string; quantity: number; expires?: string; walk?: number }>, today?: string) {
  const open = stock.filter((lot) => !(today && lot.expires && dayNumber(lot.expires) < dayNumber(today))).map((lot) => ({ ...lot })).sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || (a.walk ?? 0) - (b.walk ?? 0)), stops = new Map<string, { place: string; item: string; walk: number; expires?: string; quantity: number; for: Array<{ order: string; quantity: number }> }>(), missing: Array<{ order: string; item: string; quantity: number }> = [];
  for (const order of orders) for (const line of order.lines) {
    let rest = line.quantity;
    for (const lot of open) { if (lot.item !== line.item || lot.quantity <= 0) continue; const take = Math.min(rest, lot.quantity), key = `${lot.place}|${lot.item}|${lot.expires ?? ''}`, stop = stops.get(key) ?? { place: lot.place, item: lot.item, walk: lot.walk ?? 0, ...(lot.expires ? { expires: lot.expires } : {}), quantity: 0, for: [] }; lot.quantity = near(lot.quantity - take); stop.quantity = near(stop.quantity + take); stop.for.push({ order: order.id, quantity: take }); stops.set(key, stop); rest = near(rest - take); if (!rest) break; }
    if (rest) missing.push({ order: order.id, item: line.item, quantity: rest });
  }
  return { stops: [...stops.values()].sort((a, b) => a.walk - b.walk || a.place.localeCompare(b.place, undefined, { numeric: true })), missing };
}
type Size = readonly [number, number, number];
const TURNS = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]] as const;
interface Placed { id: string; at: number[]; size: number[] }
/** Where a piece can lie in a box beside those already in it: the lowest, furthest back corner that is free, in any of six turns. */
function room(box: Size, placed: readonly Placed[], corners: readonly number[][], piece: Size): { at: number[]; size: number[] } | undefined {
  for (const at of corners) for (const turn of TURNS) {
    const size = turn.map((axis) => piece[axis]!);
    if (size.some((side, axis) => at[axis]! + side > box[axis]! + 1e-9)) continue;
    if (placed.every((other) => size.some((side, axis) => at[axis]! + side <= other.at[axis]! + 1e-9 || other.at[axis]! + other.size[axis]! <= at[axis]! + 1e-9))) return { at: [...at], size };
  }
  return undefined;
}
/**
 * Packs goods into as few boxes as it finds, largest first, within each box's weight. Where goods and box have sizes, every
 * piece is given a place inside; a box that is not needed is not opened, and each load then takes the cheapest box it fits.
 */
export function packParcels(goods: ReadonlyArray<{ id: string; quantity?: number; weight: number; size?: Size }>, boxes: ReadonlyArray<{ id: string; size?: Size; weight: number; own?: number; price?: number }>) {
  type Good = (typeof goods)[number]; type Box = (typeof boxes)[number];
  const volume = (size?: Size) => (size ? size[0] * size[1] * size[2] : 0), pieces = goods.flatMap((good) => Array.from({ length: Math.min(good.quantity ?? 1, 5_000) }, () => good)).sort((a, b) => volume(b.size) - volume(a.size) || b.weight - a.weight);
  if (pieces.length > 1_500) throw new Error('At most 1,500 pieces can be packed at once. Pack a case of each first.');
  interface Load { box: Box; weight: number; pieces: Good[]; placed: Placed[]; corners: number[][] }
  const empty = (box: Box): Load => ({ box, weight: 0, pieces: [], placed: [], corners: [[0, 0, 0]] });
  const add = (load: Load, good: Good): boolean => {
    if (load.weight + good.weight + (load.box.own ?? 0) > load.box.weight + 1e-9) return false;
    if (good.size && load.box.size) {
      const found = room(load.box.size, load.placed, load.corners, good.size);
      if (!found) return false;
      load.placed.push({ id: good.id, ...found });
      load.corners = [...load.corners.filter((at) => at !== undefined && at.some((value, axis) => value !== found.at[axis])), ...[0, 1, 2].map((axis) => found.at.map((value, index) => (index === axis ? value + found.size[index]! : value)))].sort((a, b) => a[2]! - b[2]! || a[1]! - b[1]! || a[0]! - b[0]!);
    }
    load.weight += good.weight; load.pieces.push(good); return true;
  };
  const bySize = [...boxes].sort((a, b) => volume(b.size) - volume(a.size) || b.weight - a.weight), open: Load[] = [], cannot: string[] = [];
  for (const good of pieces) {
    if (open.some((load) => add(load, good))) continue;
    const fresh = bySize.map(empty).find((load) => add(load, good));
    if (fresh) open.push(fresh); else cannot.push(good.id);
  }
  const cheap = [...boxes].sort((a, b) => (a.price ?? volume(a.size)) - (b.price ?? volume(b.size)));
  const parcels = open.map((load) => {
    let chosen = load;
    for (const box of cheap) { if (box === load.box) break; const trial = empty(box); if (load.pieces.every((good) => add(trial, good))) { chosen = trial; break; } }
    const count: Record<string, number> = {}; for (const good of chosen.pieces) count[good.id] = (count[good.id] ?? 0) + 1;
    return { box: chosen.box.id, weight: near(chosen.weight + (chosen.box.own ?? 0), 3), items: count, ...(chosen.placed.length && chosen.placed.length <= 60 ? { places: chosen.placed } : {}) };
  });
  return { parcels, cannot: [...new Set(cannot)], note: 'places gives each piece its corner (at) and the way it is turned (size). A good arrangement, not proven the fewest boxes; padding is not counted.' };
}

export interface Reading { name: string; values?: readonly number[]; least?: number; most?: number; ok?: boolean; must?: boolean }
/** Accepts or refuses goods from a sample: each reading against its limits, the share of faults, and how well the process holds them. */
export function inspect(readings: readonly Reading[], sample?: { size: number; faults: number; allowed: number }) {
  const out = readings.map((one) => {
    if (!one.values?.length) return { name: one.name, ok: one.ok ?? null, ...(one.ok === undefined ? { why: 'nothing was measured' } : {}) };
    const count = one.values.length, mean = one.values.reduce((a, b) => a + b, 0) / count, spread = count > 1 ? Math.sqrt(one.values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1)) : 0, outside = one.values.filter((value) => (one.least !== undefined && value < one.least) || (one.most !== undefined && value > one.most)).length;
    const reach = [...(one.most === undefined ? [] : [(one.most - mean) / (3 * spread)]), ...(one.least === undefined ? [] : [(mean - one.least) / (3 * spread)])];
    if (one.least === undefined && one.most === undefined) return { name: one.name, ok: null, mean: near(mean), why: 'there are no limits' };
    return { name: one.name, ok: !outside, outside, mean: near(mean), spread: near(spread), ...(spread && count >= 5 ? { cpk: near(Math.min(...reach), 2) } : {}) };
  });
  const faults = sample ? sample.faults <= sample.allowed : true, unknown = out.filter((one) => one.ok === null).map((one) => one.name), bad = out.filter((one) => one.ok === false).map((one) => one.name);
  return { decision: bad.length || !faults ? 'refuse' as const : unknown.length ? 'not decided' as const : 'accept' as const, readings: out, ...(sample ? { faultPercent: near(sample.faults / sample.size * 100, 2) } : {}), bad, unknown };
}
/** Limits of a control chart from past readings, and the points that show the process has moved. */
export function controlChart(values: readonly number[]) {
  if (values.length < 8) throw new Error('A control chart needs at least 8 readings.');
  const mean = values.reduce((a, b) => a + b, 0) / values.length, range = values.slice(1).reduce((sum, value, index) => sum + Math.abs(value - values[index]!), 0) / (values.length - 1), sigma = range / 1.128, upper = mean + 3 * sigma, lower = mean - 3 * sigma, signals: Array<{ at: number; why: string }> = [];
  let run = 0;
  values.forEach((value, index) => { if (value > upper || value < lower) signals.push({ at: index + 1, why: 'outside the limits' }); const side = Math.sign(value - mean); run = side && Math.sign(run) === side ? run + side : side; if (Math.abs(run) === 8) signals.push({ at: index + 1, why: 'eight in a row on one side' }); });
  return { mean: near(mean), upper: near(upper), lower: near(lower), signals, steady: !signals.length };
}
