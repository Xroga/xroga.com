import assert from 'node:assert/strict';
import test from 'node:test';
import { checkTable, suggestChecks } from './checks.js';
import { answerTimes, convertLead, createAccess, dueBy, findDuplicates, firedRules, forecast, matches, mergeRecords, openMinutes, samePhone, scoreLead, shareWork } from './crm.js';
import { courseProgress, markQuiz, mastery, readNumber, reviewNext, shuffleFor } from './learn.js';
import { createOrder, deliveryWays, priceCart, sendFrom } from './orders.js';
import { auditPage, robotsAllow } from './siteAudit.js';

test('duplicates: the same mailbox or number is sure, a like name is only likely, strangers are left apart', () => {
  const people = [{ name: 'Sana Khan', email: 'sana.khan@gmail.com' }, { name: 'S. Khan', email: 'SanaKhan+shop@googlemail.com' }, { name: 'José Pérez', company: 'Acme Ltd' }, { name: 'Jose Perez', company: 'ACME' }, { name: 'Jose Marin', company: 'Acme' }, { name: 'Ali', phone: '0300 1234567' }, { name: 'علی', phone: '+92 ٣٠٠ ١٢٣٤٥٦٧' }, { name: 'Ali Raza', email: 'a@x.com' }];
  const found = findDuplicates(people, { name: 'name', email: 'email', phone: 'phone', company: 'company', callingCode: '92' });
  assert.deepEqual(found.map((group) => [group.rows, group.sure]), [[[0, 1], true], [[2, 3], false], [[5, 6], true]]);
  assert.equal(samePhone('123'), ''); const many = Array.from({ length: 20_000 }, (_, i) => ({ name: `P ${i}`, email: `p${i % 19_000}@x.io` })), started = Date.now(); assert.equal(findDuplicates(many, { name: 'name', email: 'email' }).length, 1000); assert.ok(Date.now() - started < 5_000);
  const merged = mergeRecords([{ id: 1, name: 'A', city: '' }, { id: 2, name: 'B', city: 'Lahore' }]); assert.deepEqual(merged, { record: { name: 'A', city: 'Lahore', id: 1 }, others: { name: ['B'] }, mergedFrom: [1, 2] });
});

test('a lead becomes a customer once, joined to who is known already', () => {
  const lead = { id: '7', name: 'Eva', email: 'eva@acme.com', company: 'Acme Inc' }, known = { contacts: [], companies: [{ id: 'c1', name: 'ACME' }] };
  const done = convertLead(lead, known, { name: 'Lamps', amount: 5 }); assert.equal('companyId' in done && done.companyId, 'c1'); assert.deepEqual('add' in done && done.add!.map((one) => one.kind), ['contact', 'deal']);
  assert.equal(convertLead({ ...lead, converted: { contactId: 'x' } }, known).already, true);
  assert.deepEqual(scoreLead({ size: 60, country: 'DE' }, [{ points: 10, why: 'large', when: { field: 'size', test: 'above', value: 50 } }, { points: 5, why: 'France', when: { field: 'country', test: 'is', value: 'FR' } }]), { score: 10, reasons: [{ points: 10, why: 'large' }] });
});

test('forecast: currencies stay apart and old dates are not counted', () => {
  const out = forecast([{ id: '1', amount: 100, currency: 'USD', stage: 'talk', closes: '2027-02-10' }, { id: '2', amount: 100, currency: 'EUR', stage: 'talk', closes: '2027-02-11' }, { id: '3', amount: 9, stage: 'talk', closes: '2026-01-01' }, { id: '4', amount: 50, currency: 'USD', stage: 'won', closed: '2027-01-20', created: '2027-01-01' }, { id: '5', amount: 1, stage: 'lost' }, { id: '6', amount: 1, stage: 'talk', moved: '2026-12-01' }], [{ id: 'talk', chance: 40, days: 14 }, { id: 'won', chance: 100, kind: 'won' }, { id: 'lost', chance: 0, kind: 'lost' }], '2027-01-25');
  assert.deepEqual(out.months.map((one) => [one.month, one.currency, one.weighted, one.won]), [['2027-01', 'USD', 0, 50], ['2027-02', 'EUR', 40, 0], ['2027-02', 'USD', 40, 0]]); assert.deepEqual([out.overdue, out.noDate, out.stuck[0]!.id, out.winRate, out.daysToWin], [['3'], ['6'], '6', 0.5, 19]);
});

test('answer times count open hours only, and a bot or note is no answer', () => {
  const open = { hours: { mon: ['09:00', '17:00'], tue: ['09:00', '17:00'], fri: ['09:00', '17:00'] } as const, zone: 'Asia/Karachi', holidays: ['2027-01-05'] };
  assert.equal(dueBy('2027-01-01T16:30', 60, open), '2027-01-04T04:30:00.000Z'); assert.equal(openMinutes('2027-01-01T16:30', '2027-01-04T09:30', open), 60);
  const times = answerTimes([{ at: '2027-01-04T10:00+05:00', by: 'customer' }, { at: '2027-01-04T10:01+05:00', by: 'bot' }, { at: '2027-01-04T10:05+05:00', by: 'note' }, { at: '2027-01-04T10:40+05:00', by: 'agent' }, { at: '2027-01-04T11:00+05:00', by: 'customer' }], { first: 30 }, open, '2027-01-04T11:10+05:00');
  assert.deepEqual([times.answers.map((one) => [one.minutes, one.late]), times.waiting, times.due], [[[40, true], [10, false]], true, '2027-01-04T06:30:00.000Z']); assert.throws(() => dueBy('2027-01-01', 5, { hours: {} }), /never open/);
});

test('work is shared fairly, rules fire once and never in a circle', () => {
  const shared = shareWork([{ id: '1', since: '1' }, { id: '2', since: '2', urgent: 1 }, { id: '3', since: '3', needs: ['urdu'] }, { id: '4', since: '4' }], [{ id: 'a', most: 1 }, { id: 'b', skills: ['urdu'], most: 2 }, { id: 'c', online: false }], []);
  assert.deepEqual(shared, { given: [{ id: '2', agent: 'a' }, { id: '1', agent: 'b' }, { id: '3', agent: 'b' }], left: ['4'] });
  const rules = [{ id: 'r', on: 'changed', when: { field: 'status', test: 'changed to', value: 'paid' }, do: 'thank' }] as const, now = { id: '9', status: 'Paid' };
  assert.equal(firedRules(rules, now, { status: 'open' }, { id: 'c1' })[0]!.key, 'r:9:c1'); assert.equal(firedRules(rules, now, { status: 'paid' }, { id: 'c2' }).length, 0); assert.equal(firedRules(rules, now, { status: 'open' }, { id: 'c1', byRule: true }).length, 0);
  assert.ok(matches({ city: 'São Paulo', tags: ['VIP'] }, { all: [{ field: 'city', test: 'has', value: 'sao' }, { field: 'tags', test: 'has', value: 'vip' }, { not: { field: 'mail', test: 'filled' } }] })); assert.throws(() => matches({}, { field: 'a', test: 'like' as never }), /not a test/);
});

test('access: own, team and all, hidden and locked fields, and refused by default', () => {
  const access = createAccess({ seller: { deal: { read: 'team', change: 'own', add: true, hide: ['margin'], locked: ['stage'] } }, boss: { deal: { read: 'all', change: 'all', delete: 'all' } } }), sam = { id: 's', teams: ['n'], roles: ['seller'] }, deal = { id: 1, owner: 's', team: 'n', margin: 9, stage: 'x', name: 'n' };
  assert.deepEqual([access.may(sam, 'read', 'deal', { ...deal, owner: 'z' }), access.may(sam, 'change', 'deal', { ...deal, owner: 'z' }), access.may(sam, 'delete', 'deal', deal), access.may(sam, 'read', 'salary', deal), access.may({ id: 'q', roles: [] }, 'read', 'deal', deal), access.may(sam, 'read', 'deal', {})], [true, false, false, false, false, false]);
  assert.equal('margin' in access.show(sam, 'deal', deal)!, false); assert.deepEqual(access.accept(sam, 'deal', deal, { name: 'm', stage: 'y', owner: 'z', margin: 1 }), { ok: true, change: { name: 'm' }, refused: ['stage', 'owner', 'margin'] }); assert.equal(access.show({ ...sam, roles: ['seller', 'boss'] }, 'deal', deal)!.margin, 9);
});

test('cart: codes, limits, free pieces, stacking and the better single offer', () => {
  const lines = [{ id: 'a', product: 'shirt', price: 20, quantity: 2, tags: ['wear'] }, { id: 'b', product: 'mug', price: 9.99, quantity: 1 }];
  const cart = priceCart(lines, { offers: [{ id: 'ten', kind: 'percent', value: 10, code: 'TEN' }, { id: 'ship', kind: 'free-delivery', least: 40 }, { id: 'old', kind: 'amount', value: 5, until: '2026-01-01' }], codes: [' ten ', 'nope'], delivery: 5, now: '2027-01-01' });
  assert.deepEqual([cart.subtotal, cart.discount, cart.delivery, cart.total], [49.99, 5, 0, 44.99]); assert.deepEqual(cart.refused.map((one) => one.id), ['old', 'nope']);
  assert.equal(priceCart([{ id: 'a', product: 'x', price: 10, quantity: 2 }, { id: 'b', product: 'x', price: 4, quantity: 1 }], { offers: [{ id: '3for2', kind: 'buy-get', buy: 2, get: 1 }] }).total, 20);
  const alone = priceCart(lines, { offers: [{ id: 'ten', kind: 'percent', value: 10 }, { id: 'big', kind: 'amount', value: 15, alone: true }] }); assert.deepEqual([alone.total, alone.used[0]!.id], [34.99, 'big']); assert.equal(priceCart(lines, { offers: [{ id: 'x', kind: 'amount', value: 500 }] }).total, 0);
  assert.equal(priceCart(lines, { offers: [{ id: 'x', kind: 'amount', value: 3, per: 'each', tags: ['wear'], budget: 100, spent: 96 }] }).discount, 4); assert.throws(() => priceCart([{ id: 'a', product: 'x', price: 1, quantity: 1.5 }]), /whole quantity/);
});

test('order: its state follows from what happened, and too much is refused', () => {
  const order = createOrder({ total: 100, lines: [{ id: 'l', quantity: 2 }] }); assert.deepEqual(order.state().may, ['pay', 'cancel']);
  order.add({ id: 'p', kind: 'captured', amount: 100 }); order.add({ id: 'p', kind: 'captured', amount: 100 }); assert.equal(order.state().payment, 'paid'); assert.throws(() => order.add({ id: 'p2', kind: 'captured', amount: 1 }), /more than the order/);
  assert.equal(order.add({ id: 's', kind: 'sent', lines: { l: 1 } }).delivery, 'part sent'); assert.throws(() => order.add({ id: 's2', kind: 'sent', lines: { l: 2 } }), /At most 1/); assert.throws(() => order.add({ id: 'c', kind: 'cancelled' }), /only be returned/);
  order.add({ id: 'r', kind: 'refunded', amount: 30 }); assert.throws(() => order.add({ id: 'r2', kind: 'refunded', amount: 70.01 }), /At most 70/); assert.equal(createOrder({ total: 100, lines: [{ id: 'l', quantity: 2 }], events: order.events() }).state().payment, 'part refunded');
  assert.deepEqual(sendFrom([{ product: 'a', quantity: 2 }, { product: 'b', quantity: 1 }, { product: 'c', quantity: 1 }], [{ id: 'near', stock: { a: 2 } }, { id: 'full', stock: { a: 5, b: 1 } }]), { parcels: [{ place: 'full', items: { a: 2, b: 1 } }], missing: { c: 1 } });
  assert.deepEqual(deliveryWays({ country: 'de', weight: 2, total: 60 }, [{ id: 'fast', price: 9, perKg: 1 }, { id: 'post', price: 5, freeFrom: 50 }, { id: 'us', price: 1, countries: ['US'] }]).map((one) => [one.id, one.price]), [['post', 0], ['fast', 11]]);
});

test('learning: mastery, progress, marks in other digits, and reviews', () => {
  const tries = [1, 0, 1, 1, 1].map((right, i) => ({ question: `q${i}`, right: Boolean(right) })); assert.equal(mastery(tries).mastered, true); assert.equal(mastery([{ question: 'a', right: false }, { question: 'a', right: true }], { right: 1, of: 1 }).mastered, false); assert.equal(mastery([], { right: 3, of: 5 }).needed, 3);
  const course = courseProgress([{ id: 'u' }, { id: 'a', parent: 'u' }, { id: 'b', parent: 'u', needs: ['a'] }, { id: 'x', parent: 'u', optional: true }], { a: 0.5 }); assert.deepEqual([course.done, course.next, course.lessons.map((one) => one.state)], [0.25, 'a', ['started', 'started', 'locked', 'open']]);
  assert.deepEqual(['3,5', '٣٫٥', '१२', '1/2', '1,200', 'x'].map(readNumber), [3.5, 3.5, 12, 0.5, 1200, NaN]);
  const quiz = markQuiz([{ id: '1', kind: 'many', right: ['a', 'b'] }, { id: '2', kind: 'number', right: 3.5, topic: 'sums' }, { id: '3', kind: 'text', right: ['پاکستان'] }, { id: '4', kind: 'open', points: 2 }, { id: '5', kind: 'order', right: ['x', 'y'] }], { 1: ['a', 'b', 'c'], 2: '٣٫٥', 3: 'پاکستان۔', 4: 'essay' }); assert.deepEqual([quiz.got, quiz.of, quiz.toMark, quiz.passed], [2.5, 6, ['4'], null]);
  assert.deepEqual(reviewNext({ pause: 6, ease: 2.5 }, 2, '2027-01-01'), { pause: 15, ease: 2.5, due: '2027-01-16' }); assert.equal(reviewNext({ pause: 90, ease: 2 }, 0, '2027-01-01').pause, 1); assert.deepEqual(shuffleFor([1, 2, 3, 4, 5], 'sam'), shuffleFor([1, 2, 3, 4, 5], 'sam'));
});

test('table checks: count what breaks, and what cannot be done is never a pass', () => {
  const rows = [{ id: 1, mail: 'a@b.co', from: '2027-01-01', to: '2027-01-02', n: 5 }, { id: 2, mail: 'bad', from: '2027-02-01', to: '2027-01-02', n: 7 }, { id: 2, mail: null, from: '2027-02-30', to: '2027-03-01', n: 9 }];
  const out = checkTable(rows, [{ is: 'unique', column: 'id' }, { is: 'type', column: 'mail', type: 'email' }, { is: 'above', column: 'to', other: 'from' }, { is: 'type', column: 'from', type: 'date' }, { is: 'mean', column: 'n', value: 7 }, { is: 'filled', column: 'phone' }, { is: 'growing', column: 'n' }, { is: 'in table', column: 'id', table: 'other', other: 'key' }, { is: 'matches', column: 'mail', pattern: '(a+)+$' }], { tables: { other: [{ key: 1 }] } });
  assert.deepEqual(out.results.map((one) => [one.ok, one.wrong]), [[false, 2], [false, 1], [false, 1], [false, 1], [true, 0], [null, 0], [true, 0], [false, 2], [null, 0]]); assert.equal(out.ok, false); assert.equal(checkTable(rows, []).ok, false); assert.equal(checkTable([], [{ is: 'filled', column: 'a' }]).ok, false);
  const good = Array.from({ length: 40 }, (_, i) => ({ order_id: i, city: ['Lahore', 'Berlin'][i % 2], price: 10 + (i % 9) })); assert.equal(checkTable(good, suggestChecks(good)).ok, true); assert.equal(checkTable([...good, { order_id: 3, city: 'X', price: 9000 }], suggestChecks(good)).failed, 3);
});

test('page audit: finds real faults, says what it did not check, and survives a broken page', () => {
  const bad = auditPage({ url: 'https://a.example/shop', html: '<html><head><meta name="robots" content="noindex"><script src="x.js"></script><link rel="canonical" href="https://a.example/"></head><body><h2>Hi</h2><img src=a.png><input type=text><a href="/x"><svg></svg></a><a href=/y>Click here</a><script type="application/ld+json">{bad</script></body></html>', robots: 'User-agent: GPTBot\nDisallow: /', llms: null, sitemap: false });
  for (const what of [/no title/, /noindex/, /home page/, /JSON-LD/, /language/, /viewport/, /1 of 1 pictures/, /1 form fields/, /1 buttons or links/, /hold the page back/, /GPTBot/]) assert.ok(bad.findings.some((one) => what.test(one.what)), String(what));
  const good = auditPage({ url: 'https://a.example/', html: '<html lang="ur"><head><title>دکان</title><meta name="description" content="x"><meta name="viewport" content="width=device-width"><meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:image" content="x"></head><body><h1>دکان</h1><label>نام <input></label><img src=a alt="" width=1 height=1><script type="application/ld+json">{"@type":"Store"}</script></body></html>', llms: '# x' }); assert.equal(good.serious, 0, JSON.stringify(good.findings)); assert.deepEqual(good.structured, ['Store']); assert.ok(good.notChecked.length > 4);
  const started = Date.now(); auditPage({ url: 'https://a.example/', html: '<a '.repeat(300_000) + '<button>'.repeat(20_000) }); assert.ok(Date.now() - started < 4_000, `${Date.now() - started} ms`);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /a\nAllow: /a/b', 'x', '/a/b/c'), true); assert.equal(robotsAllow('User-agent: *\nDisallow: /*.pdf$', 'x', '/f.pdf'), false); assert.equal(robotsAllow('', 'x', '/'), true);
});
