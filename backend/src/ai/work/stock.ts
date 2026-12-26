/**
 * Goods in and out: what is there, what it cost, what is promised, what to order and what a product needs. Every change
 * is a move with an id, so sending it twice counts it once, and nothing leaves that is not there. The rules were studied
 * in Batch 7 (ERPNext, Odoo, Saleor); the code is Xroga's own.
 */
import { addDays, daysBetween, workCalendar, type WorkWeek } from './dates.js';
import { shareOut, toMinor, fromMinor } from './money.js';

const near = (value: number) => Number(value.toFixed(6)) || 0;
interface Layer { quantity: number; cost: number; day: string; batch?: string; expires?: string; serial?: string }
export interface Move { id: string; kind: 'in' | 'out' | 'transfer' | 'count'; item: string; quantity?: number; day: string; place?: string; to?: string; cost?: number; batch?: string; expires?: string; serials?: readonly string[]; reservation?: string; allowExpired?: boolean; note?: string }
export interface MoveResult { id: string; item: string; quantity: number; cost: number; taken: Array<{ quantity: number; cost: number; batch?: string; serial?: string }> }
export class StockProblem extends Error { constructor(message: string, readonly short = 0) { super(message); this.name = 'StockProblem'; } }

/** createStock({ method: 'fifo' | 'lifo' | 'average', moves, reservations }): keep stock.moves() and stock.reservations() and hand them back to open it again. */
export function createStock(setup: { method?: 'fifo' | 'lifo' | 'average'; moves?: readonly Move[]; reservations?: ReadonlyArray<{ id: string; item: string; place?: string; quantity: number }> } = {}) {
  const method = setup.method ?? 'fifo', layers = new Map<string, Layer[]>(), done = new Map<string, { move: string; result: MoveResult }>(), moves: Move[] = [];
  const held = new Map<string, { id: string; item: string; place: string; quantity: number }>(), serials = new Map<string, string>();
  const key = (item: string, place = 'main') => `${place}\u0001${item}`, at = (item: string, place?: string) => layers.get(key(item, place)) ?? [];
  const sum = (list: readonly Layer[]) => near(list.reduce((total, layer) => total + layer.quantity, 0));
  const onHand = (item: string, place?: string) => (place !== undefined ? sum(at(item, place)) : near([...layers].filter(([name]) => name.endsWith(`\u0001${item}`)).reduce((total, [, list]) => total + sum(list), 0)));
  const promised = (item: string, place?: string) => near([...held.values()].filter((one) => one.item === item && (place === undefined || one.place === place)).reduce((total, one) => total + one.quantity, 0));
  const available = (item: string, place?: string) => near(onHand(item, place) - promised(item, place));
  const need = (quantity: number | undefined): number => { if (!(typeof quantity === 'number' && Number.isFinite(quantity) && quantity > 0)) throw new StockProblem('A move needs a quantity above zero.'); return near(quantity); };
  const put = (item: string, place: string | undefined, added: Layer[]) => {
    const list = [...at(item, place), ...added];
    // With average cost every unit in a place costs the same from the moment new goods arrive.
    if (method === 'average') { const units = sum(list), cost = units ? list.reduce((total, layer) => total + layer.quantity * layer.cost, 0) / units : 0; for (const layer of list) layer.cost = cost; }
    layers.set(key(item, place), list);
  };
  const take = (move: Move, quantity: number): Layer[] => {
    const list = at(move.item, move.place), usable = list.filter((layer) => (!move.batch || layer.batch === move.batch) && (!move.serials?.length || (layer.serial !== undefined && move.serials.includes(layer.serial))) && (move.allowExpired || !layer.expires || layer.expires >= move.day));
    const spoiled = sum(list) - sum(usable) > 0 && !move.batch && !move.serials?.length;
    if (move.serials?.length && sum(usable) !== quantity) throw new StockProblem(`Not all of these serial numbers are in ${move.place ?? 'main'}.`);
    if (sum(usable) < quantity) throw new StockProblem(`There are ${sum(usable)} of ${move.item} in ${move.place ?? 'main'}${spoiled ? ' that have not expired' : ''}, and ${quantity} were asked for.`, near(quantity - sum(usable)));
    // What expires first leaves first; the rest follows the way of counting cost.
    const turn = method === 'lifo' ? -1 : 1, order = [...usable].sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || turn * (a.day.localeCompare(b.day) || list.indexOf(a) - list.indexOf(b)));
    const out: Layer[] = [];
    let left = quantity;
    for (const layer of order) {
      if (left <= 0) break;
      const part = near(Math.min(left, layer.quantity));
      layer.quantity = near(layer.quantity - part); left = near(left - part);
      out.push({ ...layer, quantity: part });
    }
    layers.set(key(move.item, move.place), list.filter((layer) => layer.quantity > 0));
    return out;
  };
  const apply = (move: Move): MoveResult => {
    if (!move.id || !move.item) throw new StockProblem('A move needs an id and an item.');
    const text = JSON.stringify({ ...move, reservation: undefined }), before = done.get(move.id);
    if (before) { if (before.move === text) return before.result; throw new StockProblem(`Move ${move.id} was already made with other figures.`); }
    let taken: Layer[] = [], quantity = 0;
    if (move.kind === 'in') {
      quantity = need(move.quantity);
      if (!(typeof move.cost === 'number' && move.cost >= 0)) throw new StockProblem('Goods that come in need their cost for one unit.');
      if (move.serials?.length) {
        if (move.serials.length !== quantity || new Set(move.serials).size !== quantity) throw new StockProblem('Give one different serial number for each unit.');
        for (const serial of move.serials) if (serials.has(`${move.item}\u0001${serial}`)) throw new StockProblem(`Serial number ${serial} is already in stock.`);
        for (const serial of move.serials) serials.set(`${move.item}\u0001${serial}`, move.id);
      }
      const one = { cost: move.cost, day: move.day, ...(move.batch ? { batch: move.batch } : {}), ...(move.expires ? { expires: move.expires } : {}) };
      taken = move.serials?.length ? move.serials.map((serial) => ({ ...one, quantity: 1, serial })) : [{ ...one, quantity }];
      put(move.item, move.place, taken.map((layer) => ({ ...layer })));
    } else if (move.kind === 'out' || move.kind === 'transfer') {
      quantity = need(move.quantity ?? move.serials?.length);
      const own = move.reservation ? held.get(move.reservation) : undefined;
      if (move.reservation && (!own || own.item !== move.item || own.place !== (move.place ?? 'main'))) throw new StockProblem(`There is no reservation ${move.reservation} for this.`);
      const free = near(available(move.item, move.place ?? 'main') + Math.min(own?.quantity ?? 0, quantity));
      if (free < quantity && onHand(move.item, move.place ?? 'main') >= quantity) throw new StockProblem(`Only ${Math.max(free, 0)} of ${move.item} are free; the rest is promised.`, near(quantity - free));
      if (move.kind === 'transfer' && (!move.to || move.to === (move.place ?? 'main'))) throw new StockProblem('A transfer needs another place to go to.');
      taken = take(move, quantity);
      if (own) { own.quantity = near(own.quantity - quantity); if (own.quantity <= 0) held.delete(own.id); }
      if (move.kind === 'transfer') put(move.item, move.to, taken.map((layer) => ({ ...layer })));
      else for (const layer of taken) if (layer.serial) serials.delete(`${move.item}\u0001${layer.serial}`);
    } else {
      if (!(typeof move.quantity === 'number' && move.quantity >= 0)) throw new StockProblem('A count needs the quantity that was found.');
      const now = onHand(move.item, move.place ?? 'main'), list = at(move.item, move.place);
      quantity = near(move.quantity - now);
      if (quantity < 0) { taken = take({ ...move, allowExpired: true }, -quantity); for (const layer of taken) if (layer.serial) serials.delete(`${move.item}\u0001${layer.serial}`); }
      else if (quantity > 0) { const cost = move.cost ?? (now ? list.reduce((total, layer) => total + layer.quantity * layer.cost, 0) / now : 0); taken = [{ quantity, cost, day: move.day }]; put(move.item, move.place, taken.map((layer) => ({ ...layer }))); }
    }
    const result = { id: move.id, item: move.item, quantity, cost: near(taken.reduce((total, layer) => total + layer.quantity * layer.cost, 0)), taken: taken.map(({ quantity: units, cost, batch, serial }) => ({ quantity: units, cost: near(cost), ...(batch ? { batch } : {}), ...(serial ? { serial } : {}) })) };
    done.set(move.id, { move: text, result }); moves.push(JSON.parse(text) as Move);
    return result;
  };
  const reserve = (id: string, item: string, quantity: number, place = 'main') => {
    const before = held.get(id), wanted = need(quantity);
    if (before && (before.item !== item || before.place !== place)) throw new StockProblem(`Reservation ${id} is for something else.`);
    const free = near(available(item, place) + (before?.quantity ?? 0));
    if (free < wanted) throw new StockProblem(`Only ${Math.max(free, 0)} of ${item} are free in ${place}.`, near(wanted - free));
    held.set(id, { id, item, place, quantity: wanted });
  };
  setup.moves?.forEach((move) => apply({ ...move, reservation: undefined }));
  setup.reservations?.forEach((one) => reserve(one.id, one.item, one.quantity, one.place));
  return {
    move: apply, reserve, release: (id: string) => held.delete(id), onHand, promised, available,
    /** What the goods on hand cost, in all or for one item or place. */
    value: (item?: string, place?: string) => near([...layers].filter(([name]) => { const [where, what] = name.split('\u0001'); return (!item || what === item) && (!place || where === place); }).reduce((total, [, list]) => total + list.reduce((part, layer) => part + layer.quantity * layer.cost, 0), 0)),
    /** Batches and serial numbers on hand, with what is expired or soon will be. */
    batches: (day: string, within = 30) => [...layers].flatMap(([name, list]) => { const [place, item] = name.split('\u0001') as [string, string]; return list.filter((layer) => layer.batch || layer.serial || layer.expires).map((layer) => ({ item, place, quantity: layer.quantity, ...(layer.batch ? { batch: layer.batch } : {}), ...(layer.serial ? { serial: layer.serial } : {}), ...(layer.expires ? { expires: layer.expires, state: layer.expires < day ? 'expired' : daysBetween(day, layer.expires) <= within ? 'soon' : 'good' } : {}) })); }),
    /** How long the goods on hand have been lying there. */
    ages: (day: string, steps: readonly number[] = [30, 60, 90]) => [...layers].filter(([, list]) => list.length).map(([name, list]) => { const [place, item] = name.split('\u0001') as [string, string], amounts = [...steps.map(() => 0), 0]; for (const layer of list) { const step = steps.findIndex((most) => daysBetween(layer.day, day) <= most); amounts[step < 0 ? steps.length : step]! += layer.quantity; } return { item, place, amounts: amounts.map(near) }; }),
    /** Every place a batch or a serial number has been. */
    trace: (mark: string) => moves.filter((move) => move.batch === mark || move.serials?.includes(mark) || done.get(move.id)!.result.taken.some((part) => part.batch === mark || part.serial === mark)),
    moves: () => moves.map((move) => ({ ...move })), reservations: () => [...held.values()].map((one) => ({ ...one })),
  };
}

/** When to order again and how much: what leaves in a day, times the days until new goods come, plus a safety stock. */
export function reorder(items: ReadonlyArray<{ item: string; used: number; days: number; lead: number; safety?: number; onHand: number; promised?: number; coming?: number; cover?: number; pack?: number; least?: number }>) {
  return items.map((one) => {
    if (!(one.days > 0)) throw new Error(`“${one.item}” needs the number of days its use was counted over.`);
    const daily = one.used / one.days, level = near(daily * one.lead + (one.safety ?? 0)), expected = near(one.onHand + (one.coming ?? 0) - (one.promised ?? 0)), pack = one.pack && one.pack > 0 ? one.pack : 1;
    const wanted = expected <= level ? Math.max(level + daily * (one.cover ?? 30) - expected, one.least ?? 0) : 0;
    return { item: one.item, daily: near(daily), level, expected, order: near(Math.ceil(near(wanted / pack)) * pack), daysLeft: daily > 0 ? Math.floor(near(Math.max(one.onHand - (one.promised ?? 0), 0) / daily)) : null, urgent: daily > 0 && expected < daily * one.lead };
  });
}
/** The few items that make most of the value are A, the next B, the rest C. */
export function abcClasses(items: ReadonlyArray<{ item: string; value: number }>, a = 80, b = 95) {
  const all = items.reduce((total, one) => total + one.value, 0);
  let before = 0;
  return [...items].sort((x, y) => y.value - x.value).map((one) => { const share = all ? (before / all) * 100 : 100; before += one.value; return { ...one, share: all ? Number(((one.value / all) * 100).toFixed(2)) : 0, class: share < a ? 'A' as const : share < b ? 'B' as const : 'C' as const }; });
}
/** Adds freight, duty and other charges to the cost of what came in, shared by value, quantity or weight. */
export function landedCost(lines: ReadonlyArray<{ item: string; quantity: number; cost: number; weight?: number }>, charges: number, by: 'value' | 'quantity' | 'weight' = 'value', currency = 'USD') {
  const parts = shareOut(toMinor(charges, currency), lines.map((line) => (by === 'value' ? line.quantity * line.cost : by === 'quantity' ? line.quantity : line.quantity * (line.weight ?? 0))));
  return lines.map((line, index) => ({ item: line.item, charge: fromMinor(parts[index]!, currency), cost: near(line.cost + fromMinor(parts[index]!, currency) / line.quantity) }));
}

export interface Part { item: string; quantity: number; scrap?: number }
export type Recipes = Readonly<Record<string, { parts: readonly Part[]; makes?: number; days?: number; cost?: number }>>;
/** Items in the order they can be made, parts first. A product that needs itself is refused with the way it happens. */
function buildOrder(recipes: Recipes, wanted: readonly string[]): string[] {
  const out: string[] = [], state = new Map<string, 1 | 2>();
  const visit = (item: string, path: string[]): void => {
    if (state.get(item) === 2) return;
    if (state.get(item) === 1) throw new Error(`${[...path.slice(path.indexOf(item)), item].join(' → ')}: a product cannot need itself.`);
    state.set(item, 1);
    for (const part of recipes[item]?.parts ?? []) { if (!(part.quantity > 0)) throw new Error(`“${part.item}” in “${item}” needs a quantity above zero.`); visit(part.item, [...path, item]); }
    state.set(item, 2); out.push(item);
  };
  wanted.forEach((item) => visit(item, []));
  return out;
}
/** Everything needed to make some of a product, through all its levels, and what one of them costs. `scrap` is the share that is lost. */
export function explodeParts(recipes: Recipes, item: string, quantity = 1, costs: Readonly<Record<string, number>> = {}) {
  const order = buildOrder(recipes, [item]).reverse(), need = new Map<string, number>([[item, quantity]]), cost = new Map<string, number>(), missing: string[] = [];
  for (const one of order) { const recipe = recipes[one], units = need.get(one) ?? 0; if (recipe) for (const part of recipe.parts) need.set(part.item, near((need.get(part.item) ?? 0) + (units / (recipe.makes ?? 1)) * part.quantity / (1 - (part.scrap ?? 0)))); }
  for (const one of [...order].reverse()) {
    const recipe = recipes[one];
    if (!recipe && costs[one] === undefined) missing.push(one);
    cost.set(one, recipe ? ((recipe.cost ?? 0) + recipe.parts.reduce((total, part) => total + (part.quantity / (1 - (part.scrap ?? 0))) * (cost.get(part.item) ?? 0), 0)) / (recipe.makes ?? 1) : costs[one] ?? 0);
  }
  return { buy: order.filter((one) => !recipes[one]).map((one) => ({ item: one, quantity: need.get(one)! })), make: order.filter((one) => recipes[one]).map((one) => ({ item: one, quantity: need.get(one)! })), unitCost: near(cost.get(item)!), ...(missing.length ? { noCostFor: missing } : {}) };
}
/**
 * What to buy and make, how much and from which day, for a list of orders. Uses what is in stock and on its way first.
 * lead is days to buy; a recipe's days is days to make. Days are work days. Something that should have begun before
 * today is marked late.
 */
export function planParts(ask: { recipes: Recipes; orders: ReadonlyArray<{ item: string; quantity: number; by: string }>; stock?: Readonly<Record<string, number>>; coming?: ReadonlyArray<{ item: string; quantity: number; on: string }>; lead?: Readonly<Record<string, number>>; today: string } & WorkWeek) {
  const calendar = workCalendar(ask), needs = new Map<string, Array<{ quantity: number; by: string; for: string }>>(), stock = new Map(Object.entries(ask.stock ?? {})), coming = (ask.coming ?? []).map((one) => ({ ...one }));
  for (const order of ask.orders) { if (!(order.quantity > 0)) throw new Error('An order needs a quantity above zero.'); needs.set(order.item, [...(needs.get(order.item) ?? []), { quantity: order.quantity, by: order.by, for: order.item }]); }
  const out: Array<{ item: string; do: 'make' | 'buy'; quantity: number; start: string; by: string; late: boolean }> = [];
  for (const item of buildOrder(ask.recipes, ask.orders.map((order) => order.item)).reverse()) {
    const recipe = ask.recipes[item], merged = new Map<string, number>();
    for (const need of needs.get(item) ?? []) merged.set(need.by, near((merged.get(need.by) ?? 0) + need.quantity));
    for (const [by, wanted] of [...merged].sort(([a], [b]) => a.localeCompare(b))) {
      let left = wanted;
      const use = near(Math.min(stock.get(item) ?? 0, left)); stock.set(item, near((stock.get(item) ?? 0) - use)); left = near(left - use);
      for (const one of coming) if (left > 0 && one.item === item && one.on <= by && one.quantity > 0) { const part = Math.min(one.quantity, left); one.quantity = near(one.quantity - part); left = near(left - part); }
      if (left <= 0) continue;
      const makes = recipe?.makes ?? 1, quantity = recipe ? near(Math.ceil(near(left / makes)) * makes) : left;
      if (quantity > left) stock.set(item, near((stock.get(item) ?? 0) + quantity - left));
      const start = calendar.add(by, -(recipe ? recipe.days ?? 0 : ask.lead?.[item] ?? 0));
      out.push({ item, do: recipe ? 'make' : 'buy', quantity, start, by, late: start < ask.today });
      for (const part of recipe?.parts ?? []) needs.set(part.item, [...(needs.get(part.item) ?? []), { quantity: near((quantity / makes) * part.quantity / (1 - (part.scrap ?? 0))), by: start, for: item }]);
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
/** Days until goods that arrive today are gone, for a shelf date. */
export const useBy = (day: string, shelfDays: number): string => addDays(day, shelfDays);
