import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarFile, createBookings, freeTimes, readCalendar, repeatTimes } from './booking.js';
import { burndown, forecastFinish, mayMove, rankBetween, ranks, schedule, timelineSvg } from './plan.js';
import { abcClasses, createStock, explodeParts, landedCost, planParts, reorder } from './stock.js';

const day = '2027-01-01';
test('stock: cost by each method, nothing leaves twice or that is not there', () => {
  const moves = [{ id: '1', kind: 'in', item: 'tea', quantity: 10, cost: 2, day }, { id: '2', kind: 'in', item: 'tea', quantity: 10, cost: 3, day: '2027-01-02' }, { id: '3', kind: 'out', item: 'tea', quantity: 12, day: '2027-01-03' }] as const;
  const costs = (['fifo', 'lifo', 'average'] as const).map((method) => { const stock = createStock({ method }); return [moves.map((move) => stock.move(move).cost).at(-1), stock.value()]; });
  assert.deepEqual(costs, [[26, 24], [34, 16], [30, 20]]);
  const stock = createStock({ moves }); stock.move(moves[2]); assert.equal(stock.onHand('tea'), 8);
  assert.throws(() => stock.move({ ...moves[2], quantity: 1 }), /other figures/); assert.throws(() => stock.move({ id: '4', kind: 'out', item: 'tea', quantity: 9, day }), /There are 8 of tea/); assert.throws(() => stock.move({ id: '5', kind: 'in', item: 'tea', quantity: 1, day }), /need their cost/);
  assert.equal(createStock({ moves: stock.moves() }).value(), stock.value());
});

test('stock: promises, batches that expire, serial numbers, places and counts', () => {
  const stock = createStock();
  stock.move({ id: 'a', kind: 'in', item: 'milk', quantity: 5, cost: 1, day, batch: 'late', expires: '2027-03-01' }); stock.move({ id: 'b', kind: 'in', item: 'milk', quantity: 5, cost: 1, day: '2027-01-02', batch: 'soon', expires: '2027-01-20' });
  assert.equal(stock.move({ id: 'c', kind: 'out', item: 'milk', quantity: 2, day: '2027-01-05' }).taken[0]!.batch, 'soon');
  assert.throws(() => stock.move({ id: 'd', kind: 'out', item: 'milk', quantity: 6, day: '2027-02-01' }), /have not expired/);
  stock.reserve('order-1', 'milk', 6); assert.equal(stock.available('milk'), 2); assert.throws(() => stock.reserve('order-2', 'milk', 3), /Only 2/); assert.throws(() => stock.move({ id: 'e', kind: 'out', item: 'milk', quantity: 3, day }), /promised/);
  stock.move({ id: 'f', kind: 'out', item: 'milk', quantity: 6, day: '2027-01-06', reservation: 'order-1' }); assert.deepEqual([stock.onHand('milk'), stock.promised('milk')], [2, 0]);
  stock.move({ id: 'g', kind: 'in', item: 'phone', quantity: 2, cost: 90, day, serials: ['s1', 's2'] }); assert.throws(() => stock.move({ id: 'h', kind: 'in', item: 'phone', quantity: 1, cost: 90, day, serials: ['s1'] }), /already in stock/);
  stock.move({ id: 'i', kind: 'transfer', item: 'phone', day, serials: ['s2'], to: 'shop' }); assert.deepEqual([stock.onHand('phone', 'main'), stock.onHand('phone', 'shop'), stock.onHand('phone')], [1, 1, 2]); assert.equal(stock.trace('s2').length, 2);
  assert.throws(() => stock.move({ id: 'j', kind: 'out', item: 'phone', day, serials: ['s2'] }), /Not all/);
  assert.equal(stock.move({ id: 'k', kind: 'count', item: 'milk', quantity: 1, day }).quantity, -1); assert.equal(stock.batches('2027-02-20')[0]!.state, 'soon');
  assert.equal(createStock({ moves: stock.moves(), reservations: stock.reservations() }).onHand('phone', 'shop'), 1);
});

test('stock: what to order, what matters and what it really cost', () => {
  assert.deepEqual(reorder([{ item: 'a', used: 300, days: 30, lead: 7, safety: 20, onHand: 80, coming: 0, pack: 24, cover: 30 }])[0], { item: 'a', daily: 10, level: 90, expected: 80, order: 312, daysLeft: 8, urgent: false });
  assert.deepEqual(abcClasses([{ item: 'x', value: 5 }, { item: 'y', value: 80 }, { item: 'z', value: 15 }]).map((one) => one.item + one.class), ['yA', 'zB', 'xC']);
  assert.deepEqual(landedCost([{ item: 'a', quantity: 10, cost: 5 }, { item: 'b', quantity: 5, cost: 10 }], 20).map((one) => one.cost), [6, 12]);
});

test('production: all levels, losses, rounding to a batch, late starts, and a circle is named', () => {
  const recipes = { table: { parts: [{ item: 'leg', quantity: 4 }, { item: 'top', quantity: 1 }], days: 2, cost: 10 }, leg: { parts: [{ item: 'wood', quantity: 1, scrap: 0.2 }], makes: 1, days: 1 }, top: { parts: [{ item: 'wood', quantity: 3 }], days: 1 } };
  const needs = explodeParts(recipes, 'table', 2, { wood: 8 }); assert.deepEqual(needs.buy, [{ item: 'wood', quantity: 16 }]); assert.equal(needs.unitCost, 74);
  assert.deepEqual(explodeParts(recipes, 'table').noCostFor, ['wood']);
  const plan = planParts({ recipes, orders: [{ item: 'table', quantity: 10, by: '2027-01-29' }], stock: { leg: 15, wood: 5 }, lead: { wood: 5 }, today: '2027-01-20' });
  assert.deepEqual(plan.map((one) => [one.item, one.quantity, one.start, one.late]), [['wood', 56.25, '2027-01-19', true], ['top', 10, '2027-01-26', false], ['leg', 25, '2027-01-26', false], ['table', 10, '2027-01-27', false]]);
  assert.throws(() => explodeParts({ a: { parts: [{ item: 'b', quantity: 1 }] }, b: { parts: [{ item: 'a', quantity: 1 }] } }, 'a'), /a → b → a/);
});

test('free times: hours, busy, breaks, notice, and people in other zones', () => {
  const ali = { id: 'ali', zone: 'Asia/Karachi', hours: { mon: [['09:00', '12:00']] as const }, busy: [{ start: '2027-01-04T10:00', end: '2027-01-04T10:30' }] };
  const times = (more = {}, people: Parameters<typeof freeTimes>[0] = ali, need?: 'all' | 'one') => freeTimes(people, { from: '2027-01-04', to: '2027-01-04', minutes: 30, ...more }, need).map((one) => one.time);
  assert.deepEqual(times(), ['09:00', '09:30', '10:30', '11:00', '11:30']); assert.deepEqual(times({ after: 15, before: 15 }), ['09:00', '11:00', '11:30']); assert.deepEqual(times({ now: '2027-01-04T09:10', notice: 60 }), ['10:30', '11:00', '11:30']);
  const eva = { id: 'eva', zone: 'Europe/Berlin', hours: { mon: [['07:00', '15:00']] as const } };
  assert.deepEqual(times({}, [ali, eva]), ['11:00', '11:30']); assert.equal(freeTimes([ali, eva], { from: '2027-01-04', to: '2027-01-04', minutes: 30 }, 'one').at(-1)!.people!.join(), 'eva');
  assert.deepEqual(times({}, { ...ali, dates: { '2027-01-04': [] } }), []); assert.deepEqual(times({}, { ...ali, mostPerDay: 1 }), []); assert.equal(times({ showIn: 'UTC' })[0], '04:00');
  const night = freeTimes({ zone: 'UTC', hours: { mon: [['22:00', '02:00']] } }, { from: '2027-01-04', to: '2027-01-05', minutes: 60 }); assert.deepEqual(night.map((one) => one.time), ['22:00', '23:00', '00:00', '01:00']);
  // The clocks go forward in New York on 14 March 2027: 02:00 does not exist and 24 hours are 23.
  assert.deepEqual(freeTimes({ zone: 'America/New_York', hours: { sun: [['00:00', '05:00']] } }, { from: '2027-03-14', to: '2027-03-14', minutes: 60 }).map((one) => one.time), ['00:00', '01:00', '03:00', '04:00']);
  assert.deepEqual(freeTimes({ zone: 'Asia/Kathmandu', hours: { mon: [['09:00', '10:00']] } }, { from: '2027-01-04', to: '2027-01-04', minutes: 30 }).map((one) => one.time), ['09:00', '09:30']);
  assert.throws(() => times({ minutes: 0 }), /length above zero/); assert.throws(() => times({ to: '2030-01-01' }), /at most one year/);
});

test('bookings: not twice, fair, moved and cancelled', () => {
  const desk = createBookings({ people: [{ id: 'a', zone: 'UTC' }, { id: 'b', zone: 'UTC' }], minutes: 60 }), at = '2027-01-04T10:00Z';
  const first = desk.book({ key: 'k1', start: at }).booking!; assert.equal(desk.book({ key: 'k1', start: at }).booking!.id, first.id);
  assert.equal(desk.book({ key: 'k2', start: at }).booking!.person, 'b'); assert.equal(desk.book({ key: 'k3', start: at }).problem, 'taken'); assert.equal(desk.book({ key: 'k4', start: '2027-01-03T10:00Z' }).problem, 'closed');
  assert.equal(desk.move(first.id, '2027-01-04T11:00Z').booking!.movedFrom!.length, 1); assert.equal(desk.book({ key: 'k5', start: at }).booking!.person, 'a'); assert.equal(desk.cancel(first.id)!.state, 'cancelled'); assert.equal(desk.move(first.id, at).problem, 'cancelled');
  const group = createBookings({ people: [{ id: 't', zone: 'UTC' }], minutes: 60, seats: 2 }); assert.ok(group.book({ key: '1', start: at }).booking && group.book({ key: '2', start: at }).booking); assert.equal(group.book({ key: '3', start: at }).problem, 'taken'); assert.equal(group.book({ key: '4', start: '2027-01-04T10:30Z' }).problem, 'taken');
});

test('calendar files go out and come back, in any language, with repeats', () => {
  const file = calendarFile([{ id: 'x@app', title: 'بک, ٹیسٹ; ' + 'ل'.repeat(60), start: '2027-01-04T10:00Z', end: '2027-01-04T11:00Z', note: 'one\ntwo', link: 'javascript:alert(1)' }]);
  assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)); assert.ok(!file.includes('javascript')); assert.equal(readCalendar(file, '2027-01-01', '2027-01-31').events[0]!.title, 'بک, ٹیسٹ; ' + 'ل'.repeat(60));
  const series = 'BEGIN:VEVENT\nUID:1\nSUMMARY:Standup\nDTSTART;TZID=Europe/London:20270322T090000\nDURATION:PT15M\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5\nEXDATE;TZID=Europe/London:20270324T090000\nEND:VEVENT\nBEGIN:VEVENT\nUID:1\nSUMMARY:Standup moved\nRECURRENCE-ID;TZID=Europe/London:20270331T090000\nDTSTART;TZID=Europe/London:20270331T140000\nDTEND;TZID=Europe/London:20270331T141500\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:Last Friday\nDTSTART:20270326T100000Z\nRRULE:FREQ=MONTHLY;BYDAY=-1FR\nEND:VEVENT';
  const read = readCalendar(series, '2027-03-01', '2027-04-30', 'UTC'); assert.deepEqual(read.events.map((one) => one.start), ['2027-03-22T09:00:00.000Z', '2027-03-29T08:00:00.000Z', '2027-03-31T13:00:00.000Z', '2027-04-05T08:00:00.000Z']); assert.equal(read.unread.length, 1);
  assert.deepEqual(repeatTimes({ start: '2027-03-22', every: 'week', count: 2, time: '09:00', zone: 'Europe/London', minutes: 30 }).map((one) => one.start.slice(11, 16)), ['09:00', '08:00']);
});

test('plan: links, weekends, groups, slack and the critical path', () => {
  const plan = schedule([{ id: 'phase', name: 'Build' }, { id: 'a', days: 3, parent: 'phase' }, { id: 'b', days: 2, parent: 'phase', after: ['a'] }, { id: 'c', days: 1, after: ['a'], person: 'Sam' }, { id: 'd', days: 2, after: ['phase', { id: 'c', lag: 1 }], person: 'Sam' }, { id: 'done', days: 0, after: ['d'] }], { start: '2027-01-07', holidays: ['2027-01-12'], due: '2027-01-15' });
  const at = Object.fromEntries(plan.tasks.map((task) => [task.id, [task.start, task.end, task.slack]]));
  assert.deepEqual(at, { phase: ['2027-01-07', '2027-01-14', 0], a: ['2027-01-07', '2027-01-11', 0], b: ['2027-01-13', '2027-01-14', 0], c: ['2027-01-13', '2027-01-13', 0], d: ['2027-01-15', '2027-01-18', 0], done: ['2027-01-18', '2027-01-18', 0] });
  assert.equal(plan.finish, '2027-01-18'); assert.match(plan.problems[0]!, /1 work days after 2027-01-15/); assert.match(timelineSvg(plan, { today: '2027-01-08' }), /^<svg[\s\S]*<\/svg>$/);
  const links = schedule([{ id: 'x', days: 5 }, { id: 'ss', days: 2, after: [{ id: 'x', kind: 'SS', lag: 1 }] }, { id: 'ff', days: 2, after: [{ id: 'x', kind: 'FF' }] }], { start: '2027-01-04' }).tasks; assert.deepEqual(links.map((task) => [task.start.slice(8), task.end.slice(8), task.slack]), [['04', '08', 0], ['05', '06', 2], ['07', '08', 0]]);
});

test('plan: one person is not asked to do two things, and a circle is named', () => {
  const tasks = [{ id: 'a', days: 2, person: 'S' }, { id: 'b', days: 3, person: 'S' }, { id: 'c', days: 1, after: ['b'] }];
  assert.equal(schedule(tasks, { start: '2027-01-04' }).doubled[0]!.tasks.join(), 'a,b');
  const apart = schedule(tasks, { start: '2027-01-04', oneAtATime: true }); assert.equal(apart.doubled.length, 0); assert.equal(apart.finish, '2027-01-08'); assert.equal(apart.tasks[1]!.start, '2027-01-04');
  assert.throws(() => schedule([{ id: 'a', after: ['c'] }, { id: 'b', after: ['a'] }, { id: 'c', after: ['b'] }], { start: day }), /wait for each other.*→/); assert.throws(() => schedule([{ id: 'a', after: ['zz'] }], { start: day }), /not in the plan/); assert.throws(() => schedule([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }], { start: day }), /part of itself/);
  assert.match(schedule([{ id: 'a', days: 3 }, { id: 'b', after: ['a'], startsOn: '2027-01-05' }], { start: '2027-01-04' }).problems[0]!, /ready only on 2027-01-07/);
  const many = Array.from({ length: 3000 }, (_, i) => ({ id: `t${i}`, days: 1 + (i % 4), after: i > 5 ? [`t${i - 5}`] : [], person: `p${i % 20}` })), started = Date.now(); schedule(many, { start: day, oneAtATime: true }); assert.ok(Date.now() - started < 8_000, `${Date.now() - started} ms`);
});

test('board: order, rules, burndown and an honest forecast', () => {
  let low = '', high = ''; for (let i = 0; i < 200; i += 1) { const middle = rankBetween(low, high); assert.ok(middle > low && (!high || middle < high)); if (i % 3) low = middle; else high = middle; }
  assert.ok(rankBetween('', '1') < '1'); const keys = ranks(1000); assert.deepEqual([...keys].sort(), keys); assert.equal(new Set(keys).size, 1000); assert.throws(() => rankBetween('b', 'a'), /sort before/);
  const flow = { steps: [{ id: 'todo', next: ['doing'] }, { id: 'doing', most: 1 }, { id: 'done', needs: ['result'], who: ['lead'] }] };
  assert.match(mayMove(flow, { step: 'todo' }, 'done').why!, /it can go to “doing”/); assert.match(mayMove(flow, { step: 'todo' }, 'doing', [{ step: 'doing' }]).why!, /full/); assert.match(mayMove(flow, { step: 'doing' }, 'done', [], 'lead').why!, /Fill in result/); assert.equal(mayMove(flow, { step: 'doing', result: 'ok' }, 'done', [], 'lead').ok, true);
  assert.deepEqual(burndown([{ points: 5, doneOn: '2027-01-02' }, { points: 3 }, { points: 2, addedOn: '2027-01-03' }], '2027-01-01', '2027-01-04', '2027-01-03').map((row) => row.left), [8, 3, 5, null]);
  assert.deepEqual(forecastFinish(40, [10, 20, 10], day, 7), { sure: true, good: '2027-01-22', usual: '2027-01-29', slow: '2027-01-29' }); assert.equal(forecastFinish(5, [0, 0], day).usual, null);
});
