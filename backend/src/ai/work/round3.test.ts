import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerFromData } from '../dataFiles.js';
import { awayOn, freeTimes } from './booking.js';
import { compareOffers, predictNext, supplierScores } from './buying.js';
import { checkTable, compareTables, suggestChecks } from './checks.js';
import { makeAgenda, seatGuests, splitBill } from './events.js';
import { accountStatement, amountInWords, commission, consolidate, paymentCode, ratios, taxSummary } from './figures.js';
import { checkForm, formState, type Form } from './forms.js';
import { checkKind, kindNames, whatIs } from './kinds.js';
import { markQuiz, readQuiz } from './learn.js';
import { checkBasket, joinBaskets, splitBySeller } from './orders.js';
import { goalState, rewards } from './rewards.js';
import { readWork, runWork } from './run.js';
import { auditPage } from './siteAudit.js';
import { runWorkTool, WORK_TOOLS } from './tools.js';
import { machineUse, reliability, upkeepDue } from './upkeep.js';

const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };

test('known kinds: right ones pass, and one wrong digit is told from a wrong form', () => {
  const right: Record<string, string> = { iban: 'DE89 3704 0044 0532 0130 00', card: '4111 1111 1111 1111', isin: 'US0378331005', gstin: '27AAPFU0939F1ZV', cnpj: '11.222.333/0001-81', cpf: '529.982.247-25', aadhaar: '2341 2341 2346', 'vat number': 'DE136695976', pan: 'ABCPE1234F', cnic: '35202-1234567-1', 'us routing number': '021000021', bic: 'DEUTDEFF500', isbn: '978-0-306-40615-7', issn: '0378-5955', barcode: '4006381333931', imei: '490154203237518', orcid: '0000-0002-1825-0097', doi: '10.1000/182', arxiv: '2101.00001v2', uuid: '123e4567-e89b-12d3-a456-426614174000', mac: '00:1A:2B:3C:4D:5E', ipv4: '8.8.8.8', ipv6: '2001:db8::1', 'private ip': '172.20.1.1', email: 'محمد@مثال.com', 'throwaway email': 'a@mailinator.com', web: 'https://example.com/a?b=1', domain: 'münchen.de', mime: 'image/svg+xml', md5: 'd41d8cd98f00b204e9800998ecf8427e', jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.x', ethereum: `0x${'aB'.repeat(20)}`, bitcoin: '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', geojson: '{"type":"Point","coordinates":[1,2]}', json: '[1]', colour: '#0af', version: '1.2.3-beta.1', phone: '+92 300 1234567', 'time zone': 'Asia/Karachi', country: 'PK', currency: 'PKR', language: 'pt-BR', latitude: '-33.9', longitude: '151.2', geohash: 'u4pruydq', roman: 'MCMXCIV', port: '8080', 'http status': '404', slug: 'my-page', base64: 'aGVsbG8gd29ybGQ=' };
  for (const [kind, value] of Object.entries(right)) assert.deepEqual(checkKind(value, kind), { ok: true }, `${kind}: ${value}`);
  assert.deepEqual(checkKind('0-306-40615-2', 'isbn'), { ok: true }); assert.deepEqual(checkKind('080442957X', 'isbn'), { ok: true });
  for (const [kind, value] of [['iban', 'DE89 3704 0044 0532 0130 01'], ['card', '4111 1111 1111 1112'], ['cpf', '529.982.247-26'], ['aadhaar', '2341 2341 2364'], ['gstin', '27AAPFU0939F1ZW'], ['isbn', '978-0-306-40615-8'], ['issn', '0378-5956'], ['orcid', '0000-0002-1825-0098'], ['imei', '490154203237519'], ['cpf', '111.111.111-11']]) assert.match(checkKind(value, kind!).why!, /check digit/, `${kind}: ${value}`);
  for (const [kind, value] of [['iban', 'hello'], ['ipv4', '256.1.1.1'], ['ipv6', '1::2::3'], ['email', 'a..b@x.com'], ['email', 'a@b'], ['country', 'UK'], ['country', 'ZZ'], ['currency', 'ABC'], ['time zone', 'Mars/Base'], ['language', 'xx'], ['roman', 'IIII'], ['roman', ''], ['vat number', 'QQ123'], ['private ip', '8.8.8.8'], ['web', 'javascript:alert(1)']]) assert.match(checkKind(value, kind!).why!, /not the form/, `${kind}: ${value}`);
  assert.throws(() => checkKind('x', 'constructor'), /not a known kind/);
  assert.deepEqual(whatIs('4006381333931')[0], { kind: 'barcode', sure: true }); assert.equal(whatIs('0378-5955')[0]!.kind, 'issn'); assert.deepEqual(whatIs('something else!'), []);
  // Nothing thrown at it makes it fail or take long.
  const roll = dice(5), started = Date.now(); for (let i = 0; i < 300; i += 1) for (const name of kindNames) checkKind(Array.from({ length: Math.floor(roll() * 40) }, () => String.fromCharCode(Math.floor(roll() * 300))).join(''), name);
  for (const name of kindNames) checkKind(`${'a-1.'.repeat(5_000)}!`, name); assert.ok(Date.now() - started < 20_000);
});

test('table checks know these kinds, gaps in days, late dates and first digits', () => {
  const rows = [{ i: 'DE89370400440532013000', d: '2027-01-30', n: 1.25 }, { i: 'DE89370400440532013001', d: '2027-01-31', n: 1.255 }, { i: '', d: '2027-02-03', n: 3 }];
  const { results } = checkTable(rows, [{ is: 'type', type: 'iban', column: 'i' }, { is: 'no gaps', column: 'd' }, { is: 'no gaps', column: 'd', value: 'month' }, { is: 'not future', column: 'd', value: '2027-02-01' }, { is: 'decimals', column: 'n', most: 2 }, { is: 'first digits', column: 'n' }]);
  assert.deepEqual(results.map((one) => [one.ok, one.wrong]), [[false, 1], [false, 2], [true, 0], [false, 1], [false, 1], [null, 0]]);
  assert.deepEqual(results[1]!.examples, [{ row: 3, value: '2 missing before this' }]);
  assert.equal(checkTable([{ w: '2026-12-28' }, { w: '2027-01-04' }, { w: '2027-01-18' }], [{ is: 'no gaps', column: 'w', value: 'week' }]).results[0]!.wrong, 1);
  const grown = Array.from({ length: 1_000 }, (_, i) => ({ v: 1.02 ** i })), even = Array.from({ length: 900 }, (_, i) => ({ v: 100 + i }));
  assert.equal(checkTable(grown, [{ is: 'first digits', column: 'v' }]).ok, true); assert.equal(checkTable(even, [{ is: 'first digits', column: 'v' }]).ok, false);
  assert.ok(suggestChecks(Array.from({ length: 6 }, (_, i) => ({ ip: `10.0.0.${i}` }))).some((one) => one.type === 'ipv4'));
});

const form: Form = {
  pages: [{ id: 'you', next: [{ when: { field: 'age', test: 'below', value: 18 }, to: 'parent' }, { to: 'job' }] }, { id: 'job', next: [{ to: 'end' }] }, { id: 'parent' }],
  fields: [{ id: 'age', kind: 'number', page: 'you', required: true, least: 0, most: 120, whole: true }, { id: 'mail', kind: 'email', page: 'you', required: true }, { id: 'again', page: 'you', sameAs: 'mail' }, { id: 'work', kind: 'choice', page: 'job', options: [{ value: 'yes', points: 2 }, { value: 'no' }] }, { id: 'firm', page: 'job', show: { field: 'work', test: 'is', value: 'yes' }, required: true }, { id: 'size', kind: 'number', page: 'job', show: { field: 'firm', test: 'filled' } }, { id: 'mother', page: 'parent', required: true, say: 'والدہ کا نام لکھیں' }, { id: 'day', kind: 'date', page: 'you', least: '{today+1}' }],
  results: [{ from: 0, id: 'low' }, { from: 2, id: 'high' }], routes: [{ when: { field: 'size', test: 'at least', value: 50 }, to: 'big team' }, { to: 'everyone' }], words: { required: 'یہ خانہ پُر کریں' },
};
test('a form shows, asks, branches and scores by the answers, and a hidden answer counts nowhere', () => {
  assert.deepEqual(checkForm(form), []);
  const all = { age: '٣٠', mail: ' a@b.co ', again: 'a@b.co', work: 'yes', firm: 'X', size: 60, mother: 'left over' }, good = formState(form, all, { today: '2027-01-01' });
  assert.deepEqual([good.ready, good.pages, good.points, good.result, good.to, good.answers.age, good.answers.mail, 'mother' in good.answers], [true, ['you', 'job'], 2, { id: 'high' }, 'big team', 30, 'a@b.co', false]);
  // Without a job the firm is hidden, and so is what hangs on the firm, although both were sent.
  const none = formState(form, { ...all, work: 'no' }); assert.deepEqual([none.ready, none.answers.firm, none.answers.size, none.to], [true, undefined, undefined, 'everyone']);
  const child = formState(form, { age: 12, mail: 'x', again: 'y', day: '2027-01-01' }, { today: '2027-01-01' });
  assert.deepEqual([child.pages, child.firstPage, child.problems.map((one) => `${one.field}:${one.is}`)], [['you', 'parent'], 'you', ['mail:kind', 'again:same', 'mother:required', 'day:least']]);
  assert.equal(child.problems[2]!.text, 'یہ خانہ پُر کریں'); assert.match(child.problems[3]!.text, /2027-01-02/);
  const locked: Form = { fields: [{ id: 'state' }, { id: 'price', kind: 'number', lock: { field: 'state', test: 'is', value: 'sent' } }, { id: 'colour', kind: 'choices', options: [{ value: 'red' }, { value: 'blue' }], most: 1 }, { id: 'cv', kind: 'file', accept: ['.pdf'], mostMb: 1 }] };
  assert.equal(formState(locked, { state: 'sent', price: 1 }, { before: { price: 99 } }).answers.price, 99);
  assert.deepEqual(formState(locked, { colour: ['red', 'blue'], cv: { name: 'a.exe', size: 5 } }).problems.map((one) => one.is), ['many', 'file']); assert.deepEqual(formState(locked, { colour: ['green'], cv: { name: 'a.PDF', size: 5e6 } }).problems.map((one) => one.is), ['choice', 'big']);
});
test('a form that cannot work is refused before anyone fills it in', () => {
  assert.match(checkForm({ fields: [{ id: 'a', show: { field: 'b', test: 'filled' } }, { id: 'b', show: { field: 'a', test: 'filled' } }] })[0]!, /wait for each other/);
  assert.match(checkForm({ fields: [{ id: 'a', show: { field: 'zz', test: 'filled' } }, { id: 'a' }, { id: 'c', kind: 'choice' }] }).join(' '), /“zz”, which is not in the form.*Two fields.*nothing to choose/);
  assert.match(checkForm({ fields: [{ id: 'a' }], pages: [{ id: 'p' }, { id: 'q', next: [{ to: 'p' }] }] })[0]!, /might never end/);
});

test('ratios say how they were found, and one without its figures is not guessed', () => {
  const out = ratios({ currentAssets: 300, stock: 100, currentLiabilities: 200, assets: 1000, liabilities: 600, sales: 2000, cost: 1200, expenses: 500, interest: 50, tax: 50, before: { stock: 140 } }), value = (name: string) => out.ratios.find((one) => one.name === name)?.value;
  assert.deepEqual([value('current ratio'), value('quick ratio'), value('debt to equity'), value('gross margin'), value('net margin'), value('return on equity'), value('interest cover'), value('days of stock'), out.profit], [1.5, 1, 1.5, 40, 10, 50, 6, 36.5, 200]);
  assert.deepEqual(out.notPossible.find((one) => one.name === 'cash ratio')!.missing, ['cash']);
  // With more debts than assets, a profit over negative equity would look like a loss.
  assert.ok(ratios({ assets: 100, liabilities: 150, profit: 20 }).notPossible.some((one) => one.name === 'return on equity'));
  assert.equal(ratios({ fixedCosts: 400, sales: 2000, cost: 1200 }).ratios.find((one) => one.name === 'break-even sales')!.value, 1000);
});
test('several companies become one that still balances', () => {
  const group = consolidate([{ name: 'Mother', accounts: [{ code: '1000', name: 'Bank', kind: 'asset', amount: 700 }, { code: '1200', kind: 'asset', amount: 300 }, { code: '3000', kind: 'equity', amount: 800 }, { code: '4000', kind: 'income', amount: 200 }] },
    { name: 'Daughter', rate: 1.2, averageRate: 1.1, equityRate: 1, owned: 0.75, accounts: [{ code: '1000', kind: 'asset', amount: 500 }, { code: '2000', kind: 'liability', amount: 250 }, { code: '3000', kind: 'equity', amount: 150 }, { code: '4000', kind: 'income', amount: 200 }, { code: '5000', kind: 'expense', amount: 100 }] }],
  [{ one: { company: 'Mother', account: '1200' }, other: { company: 'Daughter', account: '2000' } }]);
  assert.deepEqual([group.assets, group.liabilities, group.equity, group.profit, group.currencyDifference, group.balances, group.outsideOwners], [1300, 0, 950, 310, 40, true, { ofEquity: 75, ofProfit: 27.5 }]);
  assert.match(consolidate([{ name: 'A', accounts: [{ code: '1', kind: 'asset', amount: 5 }] }]).problems[0]!, /does not balance/);
  assert.throws(() => consolidate([{ name: 'A', accounts: [{ code: '1', kind: 'asset', amount: 5 }, { code: '2', kind: 'asset', amount: 5 }] }], [{ one: { company: 'A', account: '1' }, other: { company: 'A', account: '2' } }]), /same side/);
});
test('tax by rate, a statement and commissions', () => {
  const tax = taxSummary([{ id: 'a', date: '2027-01-05', kind: 'sale', net: 1000, rate: 20 }, { id: 'b', date: '2027-01-06', kind: 'sale', net: 100, rate: 20, credit: true }, { id: 'c', date: '2027-01-07', kind: 'purchase', net: 300, rate: 20, tax: 66 }, { id: 'd', date: '2027-01-08', kind: 'purchase', net: 200, rate: 20, reverse: true }, { id: 'e', date: '2027-02-08', kind: 'sale', net: 5, rate: 5 }], '2027-01-01', '2027-01-31');
  assert.deepEqual([tax.charged, tax.takenBack, tax.toPay, tax.check, tax.outsidePeriod], [220, 106, 114, [{ id: 'c', tax: 66, expected: 60 }], 1]);
  const sent = accountStatement([{ date: '2026-12-01', kind: 'invoice', ref: '1', amount: 100, due: '2026-12-31' }, { date: '2027-01-10', kind: 'invoice', ref: '2', amount: 50, due: '2027-02-10' }, { date: '2027-01-12', kind: 'payment', ref: 'p', amount: 60 }], '2027-01-01', '2027-01-31');
  assert.deepEqual([sent.opening, sent.closing, sent.lines.map((one) => one.balance), sent.late], [100, 90, [150, 90], [{ ref: '1', daysLate: 31, left: 40 }]]);
  const pay = commission([{ person: 'Ana', amount: 1500 }, { person: 'Ana', amount: -200 }, { person: 'Bo', amount: 400 }], { steps: [{ from: 0, percent: 5 }, { from: 1000, percent: 10 }] });
  assert.deepEqual(pay.people.map((one) => [one.person, one.commission, one.toNextStep]), [['Ana', 80, undefined], ['Bo', 20, 600]]); assert.equal(commission([{ person: 'Ana', amount: 1300 }], { whole: true, steps: [{ from: 1000, percent: 10 }] }).total, 130);
});
test('amounts in words and payment codes are what cheques and bank apps want', () => {
  assert.equal(amountInWords(1234567.05), 'One million two hundred thirty-four thousand five hundred sixty-seven US dollars and 05/100 only');
  assert.match(amountInWords(12345678, 'INR'), /^One crore twenty-three lakh forty-five thousand six hundred seventy-eight Indian rupees only$/);
  assert.match(amountInWords(-1.5, 'KWD'), /^Minus one Kuwaiti dinar.* and 500\/1000 only$/); assert.match(amountInWords(0, 'JPY'), /^Zero/);
  // The example of the Brazilian central bank, with its checksum.
  assert.equal(paymentCode({ kind: 'pix', key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' }).text, '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
  assert.equal(paymentCode({ kind: 'sepa', name: 'Müller & Söhne', iban: 'DE89 3704 0044 0532 0130 00', amount: 12.3, text: 'Rechnung 7' }).text, 'BCD\n002\n1\nSCT\n\nMüller & Söhne\nDE89370400440532013000\nEUR12.30\n\n\nRechnung 7');
  assert.equal(paymentCode({ kind: 'upi', id: 'asha@okbank', name: 'आशा', amount: 50 }).text, `upi://pay?pa=asha@okbank&pn=${encodeURIComponent('आशा')}&am=50.00&cu=INR`);
  assert.match(paymentCode({ kind: 'promptpay', id: '081-234-5678', name: 'A' }).text, /^00020101021129370016A000000677010111011300668123456785204/);
  assert.throws(() => paymentCode({ kind: 'sepa', name: 'A', iban: 'DE89 3704 0044 0532 0130 01' }), /check digit/); assert.throws(() => paymentCode({ kind: 'sepa', name: '', iban: 'x' }), /who is paid/); assert.throws(() => paymentCode({ kind: 'cash', name: 'A' } as never), /no payment code/);
});

test('the cheapest way to buy counts delivery, packs and smallest orders', () => {
  const need = [{ item: 'pen', quantity: 95 }, { item: 'ink', quantity: 10 }], offers = [{ supplier: 'A', item: 'pen', price: 1 }, { supplier: 'A', item: 'ink', price: 9 }, { supplier: 'B', item: 'pen', price: 0.8, pack: 50 }, { supplier: 'B', item: 'ink', price: 12 }, { supplier: 'C', item: 'ink', price: 1, days: 90 }];
  const out = compareOffers(need, offers, { A: { delivery: 10, freeFrom: 100 }, B: { delivery: 5 } }, { today: '2027-01-01', needBy: '2027-02-01' });
  // A: 95 + 90, sent free. B: two packs of 50 pens and the ink, with delivery. Buying the pens from B would cost the same, so one supplier is better.
  assert.deepEqual([out.best!.total, out.best!.suppliers, out.savedByMixing, out.tooLate.length], [185, ['A'], 0, 1]); assert.deepEqual([out.alone.at(-1)!.total, out.alone.at(-1)!.lines[0]!.extra], [205, 5]);
  // Against every split tried by hand.
  const roll = dice(9); for (let round = 0; round < 40; round += 1) {
    const items = ['a', 'b', 'c'], who = ['P', 'Q', 'R'], cost = Object.fromEntries(who.map((one) => [one, Object.fromEntries(items.map((item) => [item, 1 + Math.floor(roll() * 30)]))])), send = Object.fromEntries(who.map((one) => [one, Math.floor(roll() * 12)])); let least = Infinity;
    for (let mix = 0; mix < 27; mix += 1) { const chosen = [mix % 3, Math.floor(mix / 3) % 3, Math.floor(mix / 9)].map((one) => who[one]!); least = Math.min(least, chosen.reduce((sum, one, index) => sum + cost[one]![items[index]!]!, 0) + [...new Set(chosen)].reduce((sum, one) => sum + send[one]!, 0)); }
    assert.equal(compareOffers(items.map((item) => ({ item, quantity: 1 })), who.flatMap((supplier) => items.map((item) => ({ supplier, item, price: cost[supplier]![item]! }))), Object.fromEntries(who.map((one) => [one, { delivery: send[one]! }]))).best!.total, least);
  }
  assert.equal(compareOffers([{ item: 'x', quantity: 1 }], offers).best, null);
  const [good, bad] = supplierScores([{ supplier: 'A', due: '2027-01-05', came: '2027-01-04', ordered: 10, received: 10, faulty: 0 }, { supplier: 'B', due: '2027-01-05', ordered: 10 }, { supplier: 'B', due: '2027-01-02', came: '2027-01-04', ordered: 10, received: 5, faulty: 1 }], '2027-01-10');
  assert.deepEqual([good!.supplier, good!.score, bad!.onTime, bad!.averageDaysLate, bad!.price], ['A', 100, 0, 3.5, null]); assert.throws(() => supplierScores([], '2027-01-01', { onTime: 50 }), /not 100/);
});
test('a prediction uses the way that was closest on what it had not seen', () => {
  const season = Array.from({ length: 36 }, (_, i) => 100 + i + [0, 5, 20, 40, 10, 0, -10, -20, 0, 10, 30, 60][i % 12]!), year = predictNext(season, 12, { season: 12 });
  assert.match(year.way, /season/); year.next.forEach((one, i) => assert.ok(Math.abs(one.value - (100 + 36 + i + [0, 5, 20, 40, 10, 0, -10, -20, 0, 10, 30, 60][i]!)) < 22, `${i}: ${one.value}`));
  assert.ok(year.averageMiss < year.others.at(-1)!.averageMiss); assert.deepEqual(predictNext([5, 5, 5, 5, 5, 5, 5], 2).next.map((one) => one.value), [5, 5]);
  assert.ok(predictNext([9, 7, 5, 3, 1, 0, 0], 5).next.every((one) => one.value >= 0 && one.from >= 0)); assert.throws(() => predictNext([1, 2, 3]), /At least 6/); assert.match(predictNext([1, 2, 3, 4, 5, 6, 7], 1, { season: 12 }).note!, /Fewer than two/);
});

test('upkeep is due by date or by use, and breakdowns that overlap count once', () => {
  const due = upkeepDue([{ id: 'van', since: '2026-01-01', readings: [{ day: '2026-12-01', use: 9000 }, { day: '2026-12-31', use: 12000 }], jobs: [{ id: 'oil', everyUse: 10000, last: { day: '2026-10-01', use: 5000 } }, { id: 'brakes', everyMonths: 12, everyUse: 50000, last: { day: '2026-01-05', use: 0 } }, { id: 'belt', everyUse: 11000 }], until: { warranty: '2028-01-01' } }], '2027-01-01');
  assert.deepEqual(due.rows.map((row) => [row.job, row.state, row.by]), [['belt', 'overdue', 'use'], ['brakes', 'soon', 'date'], ['oil', 'later', 'use'], ['warranty runs out', 'later', 'date']]);
  assert.equal(due.rows[2]!.day, '2027-01-30'); assert.throws(() => upkeepDue([{ id: 'x', jobs: [{ id: 'y' }] }], '2027-01-01'), /how often/);
  const calm = reliability([{ from: '2027-01-02T00:00', to: '2027-01-02T10:00', why: 'belt' }, { from: '2027-01-02T05:00', to: '2027-01-02T12:00', why: 'motor' }, { from: '2027-01-09T00:00', why: 'belt' }], '2027-01-01', '2027-01-11');
  assert.deepEqual([calm.hours, calm.stoppedHours, calm.available, calm.failures, calm.hoursBetweenFailures, calm.stillBroken, calm.causes[0]!.why], [240, 60, 75, 3, 60, 1, 'belt']);
  assert.deepEqual([machineUse({ plannedMinutes: 480, stops: [{ why: 'set up', minutes: 60 }], secondsPerPiece: 60, made: 336, good: 320 }).oee, machineUse({ plannedMinutes: 480, secondsPerPiece: 60, made: 960, good: 960 }).note !== undefined], [66.7, true]);
});

test('an agenda has no clash, whatever is thrown at it', () => {
  const roll = dice(3); for (let round = 0; round < 12; round += 1) {
    const rooms = [{ id: 'big', seats: 200, has: ['screen'] }, { id: 'small', seats: 40 }], talks = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, minutes: 30 + Math.floor(roll() * 3) * 15, speakers: [`s${Math.floor(roll() * 6)}`], guests: Math.floor(roll() * 120), ...(i % 5 === 4 ? { after: [`t${i - 1}`] } : {}) }));
    const out = makeAgenda(talks, rooms, [{ day: '2027-05-01', start: '09:00', end: '17:00', breaks: [['12:00', '13:00']] }, { day: '2027-05-02', start: '09:00', end: '13:00' }], { away: { s1: [{ day: '2027-05-01', to: '11:00' }] } }), at = (id: string) => out.agenda.find((one) => one.id === id);
    assert.equal(out.agenda.length + out.notPlaced.length, 14); assert.deepEqual(out.clashes, []);
    for (const a of out.agenda) { assert.ok(a.end <= '12:00' || a.start >= '13:00' || a.day === '2027-05-02'); assert.ok(a.room === 'big' || talks.find((one) => one.id === a.id)!.guests <= 40); for (const b of out.agenda) if (a.id !== b.id && a.day === b.day && a.start < b.end && b.start < a.end) { assert.notEqual(a.room, b.room); assert.notEqual(a.speakers![0], b.speakers![0]); } }
    for (const talk of talks) if ('after' in talk && at(talk.id)) { const first = at((talk as { after: string[] }).after[0]!)!; assert.ok(first.day < at(talk.id)!.day || first.end <= at(talk.id)!.start); }
  }
  const fixed = makeAgenda([{ id: 'a', minutes: 60, at: { day: '2027-05-01', start: '10:00', room: 'r' } }, { id: 'b', minutes: 60, at: { day: '2027-05-01', start: '10:30', room: 'r' } }, { id: 'c', minutes: 600 }], [{ id: 'r' }], [{ day: '2027-05-01', start: '09:00', end: '12:00' }]);
  assert.equal(fixed.clashes.length, 2); assert.match(fixed.notPlaced[0]!.why, /longer than any day/);
});
test('a shared bill adds up to the cent and is settled in few payments', () => {
  const trip = splitBill([{ what: 'dinner', amount: 100 }, { what: 'wine', amount: 20, by: ['Ana', 'Bo'] }], ['Ana', 'Bo', 'چاند'], { tipPercent: 10, paid: { Ana: 132 } });
  assert.deepEqual([trip.total, trip.people.map((one) => one.owes), trip.give], [132, [47.68, 47.66, 36.66], [{ from: 'Bo', to: 'Ana', amount: 47.66 }, { from: 'چاند', to: 'Ana', amount: 36.66 }]]);
  const roll = dice(4); for (let i = 0; i < 100; i += 1) { const people = ['a', 'b', 'c', 'd', 'e'], out = splitBill([{ what: 'x', amount: Number((roll() * 100).toFixed(2)), by: people.slice(0, 1 + Math.floor(roll() * 5)) }, { what: 'y', amount: Number((roll() * 90).toFixed(2)) }], people, { tip: 3.33 }); assert.equal(Number(out.people.reduce((sum, one) => sum + one.owes, 0).toFixed(2)), out.total); const paid = { a: out.total }; assert.ok(splitBill([{ what: 'x', amount: 10 }], people, { paid }).people.length === 5); }
  assert.throws(() => splitBill([{ what: 'x', amount: 1, by: ['nobody'] }], ['a']), /not among/); assert.equal(splitBill([{ what: 'x', amount: 9 }], ['a', 'b'], { paid: { a: 5 } }).stillToPay, 4);
  assert.deepEqual(seatGuests([{ id: 'late', size: 2, waited: 1 }, { id: 'first', size: 2, waited: 20 }, { id: 'crowd', size: 12 }], [{ id: 't4', seats: 4 }, { id: 't2', seats: 2, freeIn: 15 }]).map((one) => [one.id, one.table]), [['first', 't4'], ['late', 't2'], ['crowd', null]]);
});
test('points, badges and streaks count a deed once and a goal says if it keeps pace', () => {
  const day = (n: number) => `2027-01-0${n}`, deeds = [1, 2, 3, 5].map((n) => ({ id: `d${n}`, person: 'Ana', at: `${day(n)}T20:00:00Z`, kind: 'lesson', points: 10 })), out = rewards([...deeds, deeds[0]!, { id: 'z', person: 'Bo', at: day(5), kind: 'lesson', points: 40 }], { today: day(6), zone: 'UTC', levels: [{ name: 'new', from: 0 }, { name: 'keen', from: 50 }], badges: [{ id: 'three', days: 3 }, { id: 'ten', times: 10 }] }).people;
  assert.deepEqual(out.map((one) => [one.place, one.person, one.points, one.streak, one.longestStreak, one.toNext]), [[1, 'Ana', 40, 1, 3, 10], [1, 'Bo', 40, 1, 1, 10]]); assert.deepEqual(out[0]!.badges, [{ id: 'three', since: day(3) }]);
  // 20:00 in London is the next day in Karachi.
  assert.equal(rewards([deeds[0]!], { today: day(3), zone: 'Asia/Karachi' }).people[0]!.streak, 1); assert.equal(rewards([deeds[0]!], { today: day(3) }).people[0]!.streak, 0);
  const month = { target: 100, now: 30, from: '2027-01-01', to: '2027-01-31' }; assert.deepEqual([goalState(month, '2027-01-16').state, goalState({ ...month, now: 60 }, '2027-01-16').state, goalState(month, '2027-02-01').state, goalState({ ...month, target: 40, lower: true }, '2027-01-10').state], ['behind', 'on track', 'missed', 'on track']); assert.equal(goalState(month, '2027-01-17').perDay, 5);
});

test('baskets are joined, checked again and split by seller without losing a cent', () => {
  assert.deepEqual(joinBaskets([{ product: 'a', quantity: 2 }, { product: 'a', quantity: 1, choice: { size: 'S' } }], [{ product: 'a', quantity: 5 }, { product: 'b', quantity: 1 }]).map((one) => one.quantity), [5, 1, 1]); assert.equal(joinBaskets([{ product: 'a', quantity: 2 }], [{ product: 'a', quantity: 5 }], 'sum')[0]!.quantity, 7);
  const seen = checkBasket([{ product: 'a', quantity: 2, price: 5, choice: { c: 1 } }, { product: 'a', quantity: 2, price: 5, choice: { c: 2 } }, { product: 'b', quantity: 1 }, { product: 'constructor', quantity: 1 }], { a: { price: 6, left: 3 }, b: { price: 1, left: 0 } });
  assert.deepEqual([seen.lines.map((one) => one.quantity), seen.changes.map((one) => one.is), seen.mustAsk], [[2, 1], ['dearer', 'fewer', 'dearer', 'sold out', 'gone'], true]);
  const roll = dice(8); for (let i = 0; i < 60; i += 1) { const lines = Array.from({ length: 5 }, (_, n) => ({ id: `${n}`, seller: `s${Math.floor(roll() * 3)}`, total: Number((roll() * 50 + 1).toFixed(2)) })), all = lines.reduce((sum, one) => sum + one.total, 0), out = splitBySeller({ lines, discount: 3.33, discountBy: i % 2 ? 'market' : 'sellers', delivery: { [lines[0]!.seller]: 4.99 } }, { percent: 12.5, fixed: 0.3 }), sum = (pick: (one: (typeof out.orders)[number]) => number) => Number(out.orders.reduce((total, one) => total + pick(one), 0).toFixed(2));
    assert.equal(sum((one) => one.buyerPays), Number((all - 3.33 + 4.99).toFixed(2))); assert.equal(Number((sum((one) => one.sellerGets) + out.marketKeeps).toFixed(2)), out.paid); }
  assert.throws(() => splitBySeller({ lines: [{ id: '1', seller: 'a', total: 1 }], discount: 2 }, { percent: 1 }), /larger than the goods/);
});

test('quiz files of other programs are read, and what cannot be read is named', () => {
  const gift = `// a note\n$CATEGORY: x\n\n::Capital:: What is the capital of پاکستان? {=Islamabad#Yes ~Lahore ~Karachi#No, that is the largest}\n\nThe sun is a star.{T}\n\nTwo primes \\{below ten\\}? {~%50%3 ~%50%7 ~%-100%8}\n\nPi? {#3.14:0.01}\n\nBetween{#1..5}\n\nWho wrote it? {=Shakespeare =William Shakespeare}\n\nSay why. {}\n\nMatch {=cat -> meow =dog -> woof}\n\n::Broken:: no answers here`, read = readQuiz(gift);
  assert.deepEqual(read.questions.map((one) => one.kind), ['one', 'one', 'many', 'number', 'number', 'text', 'open', 'pairs']); assert.deepEqual([read.questions[0]!.id, read.questions[0]!.text, read.questions[2]!.text], ['Capital', 'What is the capital of پاکستان?', 'Two primes {below ten}?']);
  assert.deepEqual(read.questions[7]!.pairs, [{ left: 'cat', right: 'meow' }, { left: 'dog', right: 'woof' }]); assert.match(read.problems.join(' '), /“Broken” has no answers/);
  assert.equal(markQuiz(read.questions.slice(0, 6), { Capital: 'a', q2: 'true', q3: ['a', 'b'], q4: '3,14', q5: 4, q6: 'william shakespeare.' }).got, 6);
  const item = (body: string, value = '<correctResponse><value>B</value></correctResponse>', type = 'baseType="identifier"') => `<assessmentItem identifier="i1" title="T"><responseDeclaration identifier="R" cardinality="single" ${type}>${value}</responseDeclaration><itemBody>${body}</itemBody></assessmentItem>`;
  const two = readQuiz(item('<choiceInteraction responseIdentifier="R"><prompt>Pick &amp; go</prompt><simpleChoice identifier="A">One</simpleChoice><simpleChoice identifier="B">Two</simpleChoice></choiceInteraction>')).questions[0]!; assert.deepEqual([two.kind, two.text, two.choices, 'right' in two && two.right], ['one', 'Pick & go', [{ id: 'A', text: 'One' }, { id: 'B', text: 'Two' }], ['B']]);
  const three = readQuiz('<qti-assessment-item identifier="n"><qti-response-declaration identifier="R" cardinality="single" base-type="float"><qti-correct-response><qti-value>2.5</qti-value></qti-correct-response></qti-response-declaration><qti-item-body><p>Half of 5 is <qti-text-entry-interaction response-identifier="R"/></p></qti-item-body></qti-assessment-item>'); assert.deepEqual([three.questions[0]!.kind, 'right' in three.questions[0]! && three.questions[0].right, three.problems], ['number', 2.5, []]);
  assert.match(readQuiz(item('<hotspotInteraction responseIdentifier="R"></hotspotInteraction>')).problems[0]!, /cannot be read here/); assert.equal(readQuiz('What?\nA. x\nB) y\nANSWER: B\n').questions[0]!.kind, 'one'); assert.match(readQuiz('hello').problems[0]!, /No question/);
});

test('someone who travels is free by the clock there, and someone away has a stand-in', () => {
  const ask = { from: '2027-01-04', to: '2027-01-05', minutes: 60 }, ana = { id: 'ana', zone: 'Europe/Berlin', hours: { mon: [['09:00', '10:00']], tue: [['09:00', '10:00']] } as const, travel: [{ from: '2027-01-05', to: '2027-01-06', zone: 'America/New_York' }] };
  assert.deepEqual(freeTimes(ana, { ...ask, showIn: 'UTC' }).map((one) => one.time), ['08:00', '14:00']); assert.equal(freeTimes({ ...ana, away: [{ from: '2027-01-04', to: '2027-01-04' }] }, ask).length, 1);
  const people = [{ id: 'a', away: [{ from: '2027-01-04', to: '2027-01-08', standIn: 'b' }, { from: '2027-01-09', to: '2027-01-10' }] }, { id: 'b', away: [{ from: '2027-01-05', to: '2027-01-05', standIn: 'c' }] }, { id: 'c' }]; assert.deepEqual(awayOn(people, 'a', '2027-01-05'), { away: true, back: '2027-01-11', standIn: 'c' }); assert.deepEqual(awayOn(people, 'c', '2027-01-05'), { away: false });
  assert.deepEqual(awayOn([{ id: 'a', away: [{ from: '2027-01-01', to: '2027-01-02', standIn: 'b' }] }, { id: 'b', away: [{ from: '2027-01-01', to: '2027-01-02', standIn: 'a' }] }], 'a', '2027-01-01'), { away: true, back: '2027-01-03' });
});
test('the page check looks at autofill, pasting and what agents are told', () => {
  const say = (body: string) => auditPage({ url: 'https://x.example/', html: `<html lang="en"><body>${body}</body></html>` }).findings.map((one) => one.what).join(' ');
  assert.match(say('<form toolname="book"><input type="email" onpaste="return false"></form>'), /name themselves for AI agents.*do not say so \(autocomplete\)|autocomplete.*name themselves/s); assert.match(say('<input type="password" onpaste="return false">'), /refuses pasted text/); assert.doesNotMatch(say('<form toolname="a" tooldescription="b"><input type="email" autocomplete="email"></form>'), /autocomplete|AI agents/);
});

test('in the chat, a further job is asked about, then done, and shown in words', async () => {
  const seen: string[] = [], block = (job: object) => `\`\`\`work\n${JSON.stringify(job)}\n\`\`\``, replies = [block({ tool: 'how', jobs: ['split_bill', 'nothing'] }), block({ tool: 'split_bill', title: 'खर्च बाँटना', items: [{ what: 'khana', amount: 90 }], people: ['A', 'B', 'C'], paid: { A: 90 } }), 'B aur C ₹30 A ko dein.'];
  const reply = await answerFromData(undefined, async (turns) => { seen.push(turns.at(-1)?.content ?? ''); return { text: replies[seen.length - 1]! }; }, undefined, undefined, { person: '', read: async () => { throw new Error('no network'); } });
  assert.equal(reply.text, replies[2]); assert.match(seen[1]!, /"split_bill":"items:.*"nothing":"there is no such job"/s); assert.match(seen[2]!, /खर्च बाँटना[\s\S]*"from":"B","to":"A","amount":30/);
  assert.equal(readWork(block({ tool: 'how', jobs: [] }))[0]!.title, 'Calculating');
  assert.match(await runWork([{ tool: 'read_quiz', title: 'Quiz', args: { file: 'quiz.gift' } }], { person: '', read: async () => { throw new Error(); }, files: [{ name: 'quiz.gift', text: 'Sky?{=blue ~red}' }] }), /"kind":"one"/);
});
test('every further job says what it takes when it is asked wrongly', () => {
  for (const [name, tool] of Object.entries(WORK_TOOLS)) if (tool.about) { let said = ''; try { said = runWorkTool(name, {}); } catch (error) { said = (error as Error).message; assert.ok(said.includes('It takes '), name); assert.doesNotMatch(said, /undefined|\[object|Cannot read/, `${name}: ${said}`); } }
});

test('every packed piece has its own place inside the box', async () => {
  const { packParcels } = await import('./warehouse.js');
  // Three slabs of 6 × 10 × 10 pass a volume estimate for a 10 cube twice over, but only one lies in it.
  assert.equal(packParcels([{ id: 's', quantity: 3, weight: 1, size: [6, 10, 10] }], [{ id: 'cube', size: [10, 10, 10], weight: 100 }]).parcels.length, 3);
  let seed = 7; const next = (most: number) => 1 + (seed = (seed * 48271) % 2147483647) % most;
  for (let round = 0; round < 40; round += 1) {
    const goods = Array.from({ length: 6 }, (_, index) => ({ id: 'g' + index, quantity: next(5), weight: next(4), size: [next(9), next(9), next(9)] as const }));
    const box = [{ id: 'big', size: [20, 15, 12] as const, weight: 40, own: 1 }, { id: 'small', size: [10, 10, 10] as const, weight: 15, own: 0.5 }];
    const made = packParcels(goods, box);
    assert.equal(made.parcels.reduce((sum, one) => sum + Object.values(one.items).reduce((a, b) => a + b, 0), 0), goods.reduce((sum, one) => sum + one.quantity, 0));
    for (const parcel of made.parcels) {
      const inside = box.find((one) => one.id === parcel.box)!, places = parcel.places!;
      assert.ok(parcel.weight <= inside.weight);
      places.forEach((one, index) => {
        assert.ok(one.size.every((side, axis) => one.at[axis]! >= 0 && one.at[axis]! + side <= inside.size[axis]!), 'outside the box');
        for (const other of places.slice(index + 1)) assert.ok(one.size.some((side, axis) => one.at[axis]! + side <= other.at[axis]! || other.at[axis]! + other.size[axis]! <= one.at[axis]!), 'two pieces in one place');
      });
    }
  }
});

test('near-free delivery is pointed out and matching pairs are marked', async () => {
  const { compareOffers } = await import('./buying.js'), { markQuiz, readQuiz } = await import('./learn.js');
  const made = compareOffers([{ item: 'pen', quantity: 9 }], [{ supplier: 'A', item: 'pen', price: 5 }], { A: { delivery: 10, freeFrom: 50 } });
  assert.deepEqual(made.nearlyFree, [{ supplier: 'A', buyMore: 5, saves: 5 }]);
  assert.equal(compareOffers([{ item: 'pen', quantity: 2 }], [{ supplier: 'A', item: 'pen', price: 5 }], { A: { delivery: 10, freeFrom: 50 } }).nearlyFree, undefined);
  const { questions } = readQuiz('Capitals {=France -> Paris =Japan -> Tokyo}');
  const marked = markQuiz(questions, { [questions[0]!.id]: { France: 'paris', Japan: 'Kyoto' } });
  assert.equal(marked.share, 0.5);
  assert.equal(markQuiz(questions, { [questions[0]!.id]: 'nonsense' }).share, 0);
});

test('cells are held to a JSON schema and a written date format, and drift is measured', () => {
  const rows = [{ extra: '{"qty":2,"tags":["a"]}', day: '28/02/2026' }, { extra: '{"qty":0,"tags":["a","a"]}', day: '30/02/2026' }, { extra: { qty: 1 }, day: '2026-02-01' }];
  const result = checkTable(rows, [{ is: 'schema', column: 'extra', schema: { type: 'object', required: ['qty'], properties: { qty: { type: 'integer', minimum: 1 }, tags: { type: 'array', uniqueItems: true } }, additionalProperties: false } }, { is: 'date format', column: 'day', pattern: '%d/%m/%Y' }, { is: 'schema', column: 'extra', schema: { format: 'x' } }]);
  assert.deepEqual(result.results.map((one) => one.wrong), [1, 2, 0]);
  assert.equal(result.results[2]!.ok, null);
  const before = Array.from({ length: 200 }, (_, n) => ({ kind: n % 2 ? 'a' : 'b', size: n % 50 })), after = Array.from({ length: 200 }, (_, n) => ({ kind: n % 10 ? 'a' : 'b', size: (n % 50) + 30 }));
  const [kind, size] = compareTables(before, after).columns as Array<{ klDivergence: number; cramersPhi?: number }>;
  assert.ok(kind!.klDivergence > 0.1 && kind!.cramersPhi! > 0.3 && size!.klDivergence > 0.2);
});

test('the audit finds a library loaded twice and styles nothing uses', () => {
  const style = Array.from({ length: 12 }, (_, n) => `.gone${n} a:hover{color:red}`).join('') + '.here{color:blue} h1{margin:0}';
  const found = (html: string) => auditPage({ html, url: 'https://example.com/' }).findings.map((one) => one.what).join('\n');
  assert.match(found(`<style>${style}</style><h1 class="here">x</h1>`), /12 of 14 style rules match nothing/);
  assert.doesNotMatch(found(`<style>${style}</style><script src="/a.js"></script><h1>x</h1>`), /style rules/);
  assert.match(found('<script src="https://a.example/jquery-3.6.0.min.js"></script><script src="/js/jquery.js"></script><script src="/one/index.js"></script><script src="/two/index.js"></script>'), /more than once: jquery\./);
});
