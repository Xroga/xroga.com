/**
 * xroga-shopdesk, written into a build that imports it: running a shop after the sale. Order steps that cannot be skipped or
 * turned back, returns, stock as a history instead of one number, sales figures by day in the shop's own time zone, and
 * tables for a spreadsheet. It uses nothing of the page, so the same file works on the server, where these rules belong.
 */
export const SHOP_DESK = String.raw`
/** Which step may follow which. A shop with other steps passes its own list. */
var ORDER_STEPS = { placed: ['confirmed', 'cancelled'], confirmed: ['packed', 'cancelled'], packed: ['shipped', 'cancelled'], shipped: ['delivered', 'returned'], delivered: ['returned'], cancelled: [], returned: [] };

function nextSteps(order, steps) { return ((steps || ORDER_STEPS)[order.status] || []).slice(); }

/**
 * moveOrder(order, 'shipped', { by: 'user id', at: Date.now(), tracking: 'AB123', note: '' }) gives a new order with the move in its history,
 * or throws a sentence that can be shown. Save it only where the stored status is still the one it came from (… where id = ? and status = ?).
 */
function moveOrder(order, to, move, steps) {
  var all = steps || ORDER_STEPS, info = move || {};
  if (!all[to]) throw new Error('There is no step called ' + to + '.');
  if (order.status === to) return order;
  if (nextSteps(order, all).indexOf(to) < 0) throw new Error('An order that is ' + order.status + ' cannot become ' + to + '.');
  if (to === 'shipped' && !info.tracking && !order.tracking && !info.ownDelivery) throw new Error('Add the tracking number, or say that you deliver it yourself.');
  var next = Object.assign({}, order, { status: to, history: (order.history || []).concat([{ from: order.status, to: to, by: info.by || null, at: info.at || Date.now(), note: info.note || '' }]) });
  if (info.tracking) next.tracking = info.tracking;
  return next;
}

/** What each step does to the stock: put aside when placed, gone when shipped, free again when cancelled, back when returned in good order. */
function stockMovesOf(order, to, at) {
  var kind = { placed: 'hold', shipped: 'sale', cancelled: 'release', returned: 'return' }[to];
  if (!kind) return [];
  return order.lines.map(function (l) { var move = { key: order.id + ':' + to + ':' + l.id, item: l.id, kind: kind, quantity: l.quantity, order: order.id, at: at || Date.now() }, place = l.place || order.place; if (place) move.place = place; return move; });
}

/** Goods taken from one warehouse to another: two moves that belong together. Each move of stock can carry place, the warehouse it happened in. */
function moveStock(id, item, quantity, from, to, at) {
  if (!(quantity > 0) || Math.floor(quantity) !== quantity || from === to) throw new Error('Choose how many and two different places.');
  return [{ key: id + ':out', item: item, kind: 'adjust', quantity: -quantity, place: from, at: at || Date.now() }, { key: id + ':in', item: item, kind: 'adjust', quantity: quantity, place: to, at: at || Date.now() }];
}

/** Stock worked out from its moves, in all places or, with place, in one warehouse. The same move twice (a repeated message) counts once. kinds: receive, hold, release, sale, return, adjust (may be below zero). */
function stockOf(moves, item, place) {
  var seen = {}, here = 0, held = 0;
  moves.forEach(function (m) {
    if (m.item !== item || (place !== undefined && m.place !== place) || (m.key && seen[m.key])) return;
    if (m.key) seen[m.key] = true;
    if (m.kind === 'receive' || m.kind === 'return' || m.kind === 'adjust') here += m.quantity;
    else if (m.kind === 'hold') held += m.quantity;
    else if (m.kind === 'release') held -= m.quantity;
    else if (m.kind === 'sale') { here -= m.quantity; held -= m.quantity; }
  });
  return { here: here, held: held, free: here - held };
}

/** What runs out soon at the pace of the last days: [{ item, free, perDay, daysLeft, order }], the most urgent first. */
function runningLow(moves, ask) {
  var set = ask || {}, now = set.now || Date.now(), days = set.days || 30, wait = set.deliveryDays || 7, items = {}, seen = {};
  moves.forEach(function (m) { items[m.item] = items[m.item] || 0; if (m.kind === 'sale' && m.at > now - days * 864e5 && m.at <= now && !(m.key && seen[m.key])) items[m.item] += m.quantity; if (m.key) seen[m.key] = true; });
  return Object.keys(items).map(function (item) {
    var free = stockOf(moves, item).free, perDay = items[item] / days, left = perDay ? free / perDay : Infinity;
    return { item: item, free: free, perDay: perDay, daysLeft: Math.max(0, left), order: Math.max(0, Math.ceil(perDay * (wait + days) - free)) };
  }).filter(function (one) { return one.free <= (set.least || 0) || one.daysLeft <= wait * 1.5; }).sort(function (a, b) { return a.daysLeft - b.daysLeft || a.free - b.free; });
}

/**
 * What a return pays back: refundFor(order, [{ id, quantity }], { delivery: true }). Each line has price (of one) and quantity; the order has discount and delivery.
 * The discount is shared out by value, and nothing is paid back twice: order.refunds holds the earlier ones, [{ lines: [{ id, quantity }], amount }].
 */
function refundFor(order, back, ask) {
  var goods = order.lines.reduce(function (sum, l) { return sum + l.price * l.quantity; }, 0), before = order.refunds || [], discount = order.discount || 0, value = 0, part = 0, left = 0;
  order.lines.forEach(function (l) {
    var gone = before.reduce(function (sum, r) { return sum + (r.lines || []).reduce(function (n, x) { return n + (x.id === l.id ? x.quantity : 0); }, 0); }, 0), want = back.reduce(function (n, x) { return n + (x.id === l.id ? x.quantity : 0); }, 0);
    if (want < 0 || Math.floor(want) !== want || want > l.quantity - gone) throw new Error('Only ' + (l.quantity - gone) + ' of ' + (l.title || l.id) + ' can still be returned.');
    part += l.price * (gone + want); value += l.price * want; left += l.quantity - gone - want;
  });
  if (!value) throw new Error('Choose what is returned.');
  var paid = function (worth) { return worth - Math.round(discount * (goods ? worth / goods : 0)); }, amount = paid(part) - paid(part - value);
  if (ask && ask.delivery && !left && !before.some(function (r) { return r.delivery; })) amount += order.delivery || 0;
  return amount;
}

/** The day a moment belongs to in the shop's own time zone, as 2026-12-25. */
function dayOf(at, zone) {
  var parts = {};
  new Intl.DateTimeFormat('en-US', { timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).forEach(function (p) { parts[p.type] = p.value; });
  return parts.year + '-' + parts.month + '-' + parts.day;
}

/**
 * salesFigures(orders, { from: '2026-12-01', to: '2026-12-31', zone: 'Asia/Kolkata' }): days with no sale are there too, as 0.
 * An order: { id, at, status, total, customer, paid, lines: [{ product, title, quantity, price, cost }], refunds: [{ amount, at }] }. Cancelled ones do not count.
 */
function salesFigures(orders, ask) {
  var zone = ask.zone, days = [], byDay = {}, products = {}, buyers = {}, sum = { orders: 0, sold: 0, refunds: 0, unpaid: 0, cost: 0, items: 0 }, unknown = false;
  for (var d = Date.parse(ask.from + 'T00:00:00Z'); d <= Date.parse(ask.to + 'T00:00:00Z') && days.length < 4000; d += 864e5) { var name = new Date(d).toISOString().slice(0, 10), empty = { day: name, orders: 0, sold: 0, refunds: 0 }; days.push(empty); byDay[name] = empty; }
  var first = {};
  orders.forEach(function (o) { if (o.status !== 'cancelled' && o.customer !== undefined && o.customer !== null) first[o.customer] = Math.min(first[o.customer] === undefined ? Infinity : first[o.customer], o.at); });
  orders.forEach(function (o) {
    (o.refunds || []).forEach(function (r) { var on = byDay[dayOf(r.at || o.at, zone)]; if (on) { on.refunds += r.amount; sum.refunds += r.amount; } });
    var day = byDay[dayOf(o.at, zone)];
    if (!day || o.status === 'cancelled') return;
    day.orders += 1; day.sold += o.total; sum.orders += 1; sum.sold += o.total;
    if (o.paid === false) sum.unpaid += o.total;
    if (o.customer !== undefined && o.customer !== null) buyers[o.customer] = (buyers[o.customer] || 0) + 1;
    o.lines.forEach(function (l) {
      var p = products[l.product] = products[l.product] || { product: l.product, title: l.title, quantity: 0, sold: 0 };
      p.quantity += l.quantity; p.sold += l.price * l.quantity; sum.items += l.quantity;
      if (l.cost === undefined || l.cost === null) unknown = true; else sum.cost += l.cost * l.quantity;
    });
  });
  var names = Object.keys(buyers);
  return { days: days, orders: sum.orders, items: sum.items, sold: sum.sold, refunds: sum.refunds, kept: sum.sold - sum.refunds, unpaid: sum.unpaid, average: sum.orders ? Math.round(sum.sold / sum.orders) : 0,
    /** Only told when every line sold carries what it cost. */
    cost: unknown ? null : sum.cost, buyers: names.length, newBuyers: names.filter(function (n) { return byDay[dayOf(first[n], zone)]; }).length, returning: names.filter(function (n) { return buyers[n] > 1 || !byDay[dayOf(first[n], zone)]; }).length,
    best: Object.keys(products).map(function (n) { return products[n]; }).sort(function (a, b) { return b.sold - a.sold; }) };
}

/** toCsv(rows, [{ key: 'id', title: 'Order' }, { title: 'Total', value: function (row) { … } }]): opens in Excel and Sheets with every script right, and a cell can never run as a formula. */
function toCsv(rows, columns, separator) {
  var by = separator || ',', cell = function (value) {
    if (value === null || value === undefined) return '';
    var text = value instanceof Date ? value.toISOString() : String(value);
    if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return text.indexOf(by) >= 0 || /["\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return '\ufeff' + [columns.map(function (c) { return cell(c.title || c.key); })].concat(rows.map(function (row) { return columns.map(function (c) { return cell(c.value ? c.value(row) : row[c.key]); }); })).map(function (line) { return line.join(by); }).join('\r\n') + '\r\n';
}

/** Days, hours, minutes and seconds until an offer really ends, or null when it is over. The end comes from the shop's data and does not start again. */
function timeUntil(end, now) {
  var left = Math.floor((new Date(end).getTime() - (now === undefined ? Date.now() : now)) / 1000);
  return left > 0 ? { days: Math.floor(left / 86400), hours: Math.floor(left / 3600) % 24, minutes: Math.floor(left / 60) % 60, seconds: left % 60 } : null;
}
`;
export const SHOP_DESK_NAMES = ['ORDER_STEPS', 'nextSteps', 'moveOrder', 'stockMovesOf', 'moveStock', 'stockOf', 'runningLow', 'refundFor', 'dayOf', 'salesFigures', 'toCsv', 'timeUntil'] as const;
