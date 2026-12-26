import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHelpers } from './helpers';
import { SHOP_DESK, SHOP_DESK_NAMES } from './shopDesk';

/* eslint-disable @typescript-eslint/no-explicit-any */
const desk: any = new Function(`${SHOP_DESK};return { ${SHOP_DESK_NAMES.join(', ')} };`)();
const order = { id: 'A1', status: 'placed', lines: [{ id: 'shirt|size=M', title: 'Shirt', quantity: 3, price: 1000 }, { id: 'mug', title: 'Mug', quantity: 1, price: 1000 }], discount: 400, delivery: 300 };

test('an order goes forward step by step, with who and when', () => {
  let now: any = order;
  for (const to of ['confirmed', 'packed']) now = desk.moveOrder(now, to, { by: 'u1', at: 5 });
  assert.throws(() => desk.moveOrder(now, 'shipped'), /tracking number/);
  now = desk.moveOrder(now, 'shipped', { tracking: 'T9' });
  assert.equal(now.tracking, 'T9');
  assert.throws(() => desk.moveOrder(now, 'cancelled'), /shipped cannot become cancelled/);
  assert.throws(() => desk.moveOrder(now, 'packed'), /cannot/);
  assert.deepEqual(now.history.map((one: any) => one.to), ['confirmed', 'packed', 'shipped']);
  assert.equal(order.status, 'placed', 'the order given stays as it was');
});

test('stock comes from its history, and a repeated move counts once', () => {
  const moves = [{ item: 'mug', kind: 'receive', quantity: 10, at: 1 }, ...desk.stockMovesOf(order, 'placed', 2), ...desk.stockMovesOf(order, 'placed', 3)];
  assert.deepEqual(desk.stockOf(moves, 'mug'), { here: 10, held: 1, free: 9 });
  moves.push(...desk.stockMovesOf(order, 'shipped', 4));
  assert.deepEqual(desk.stockOf(moves, 'mug'), { here: 9, held: 0, free: 9 });
  moves.push(...desk.stockMovesOf(order, 'returned', 5));
  assert.equal(desk.stockOf(moves, 'mug').free, 10);
  const day = 864e5, low = desk.runningLow([{ item: 'a', kind: 'receive', quantity: 40, at: 0 }, { item: 'a', kind: 'hold', quantity: 30, at: 20 * day }, { item: 'a', kind: 'sale', quantity: 30, at: 20 * day }, { item: 'b', kind: 'receive', quantity: 500, at: 0 }], { now: 30 * day });
  assert.deepEqual(low, [{ item: 'a', free: 10, perDay: 1, daysLeft: 10, order: 27 }]);
});

test('a return pays back what was paid, and never twice', () => {
  const one = desk.refundFor(order, [{ id: 'shirt|size=M', quantity: 1 }]);
  assert.equal(one, 900);
  const later = { ...order, refunds: [{ lines: [{ id: 'shirt|size=M', quantity: 1 }], amount: one }] };
  assert.throws(() => desk.refundFor(later, [{ id: 'shirt|size=M', quantity: 3 }]), /Only 2 of Shirt/);
  assert.equal(one + desk.refundFor(later, [{ id: 'shirt|size=M', quantity: 2 }, { id: 'mug', quantity: 1 }], { delivery: true }), 4000 - 400 + 300);
  assert.throws(() => desk.refundFor(order, []), /Choose/);
});

test('figures belong to the day of the shop, and empty days are shown', () => {
  const at = Date.parse('2026-12-01T20:00:00Z'), line = { product: 1, title: 'Mug', quantity: 2, price: 500 }, orders = [{ id: 1, at, status: 'delivered', total: 1000, customer: 'c', lines: [{ ...line, cost: 200 }], refunds: [{ amount: 500, at: at + 864e5 }] }, { id: 2, at: at + 864e5, status: 'placed', total: 1000, customer: 'c', paid: false, lines: [{ ...line, cost: 200 }] }, { id: 3, at, status: 'cancelled', total: 9000, customer: 'x', lines: [line] }];
  const figures = desk.salesFigures(orders, { from: '2026-12-01', to: '2026-12-04', zone: 'Asia/Kolkata' });
  assert.deepEqual(figures.days.map((one: any) => one.sold), [0, 1000, 1000, 0]);
  assert.deepEqual([figures.orders, figures.sold, figures.refunds, figures.kept, figures.unpaid, figures.average, figures.cost, figures.buyers, figures.newBuyers, figures.returning, figures.best[0].quantity], [2, 2000, 500, 1500, 1000, 1000, 800, 1, 1, 1, 4]);
  assert.equal(desk.salesFigures([{ ...orders[0], lines: [line] }], { from: '2026-12-01', to: '2026-12-04' }).cost, null, 'no profit is told from costs nobody gave');
});

test('a table opens safely in a spreadsheet, and an offer really ends', () => {
  assert.equal(desk.toCsv([{ a: '=1+1', b: -5 }, { a: 'x, "y"', b: 'नमस्ते' }], [{ key: 'a', title: 'A' }, { key: 'b' }]), '\ufeffA,b\r\n\'=1+1,-5\r\n"x, ""y""",नमस्ते\r\n');
  assert.deepEqual(desk.timeUntil(90_061_000, 0), { days: 1, hours: 1, minutes: 1, seconds: 1 });
  assert.equal(desk.timeUntil(5, 6), null);
});

test('the part is written into the build that asks for it, for page and server', () => {
  const files = withHelpers({ 'src/admin.ts': "import { salesFigures } from './xroga-shopdesk';", 'server.js': "const { moveOrder } = require('./xroga-shopdesk');" });
  assert.match(files['src/xroga-shopdesk.js']!, /export \{ ORDER_STEPS/);
  assert.match(files['xroga-shopdesk.js']!, /module\.exports = \{ ORDER_STEPS/);
});

test('goods move between warehouses, and each place has its own stock', () => {
  const moves = [{ key: 'a', item: 'mug', kind: 'receive', quantity: 10, place: 'Delhi' }, ...desk.moveStock('t1', 'mug', 4, 'Delhi', 'Pune', 5), ...desk.stockMovesOf({ id: 'o1', place: 'Pune', lines: [{ id: 'mug', quantity: 1 }] }, 'placed', 6)];
  assert.deepEqual([desk.stockOf(moves, 'mug', 'Delhi').free, desk.stockOf(moves, 'mug', 'Pune').free, desk.stockOf(moves, 'mug').here], [6, 3, 10]);
  assert.equal(desk.stockOf([...moves, ...moves], 'mug', 'Pune').here, 4);
  assert.throws(() => desk.moveStock('t2', 'mug', 1, 'Pune', 'Pune'));
});
