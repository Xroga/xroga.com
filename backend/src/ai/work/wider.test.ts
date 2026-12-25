import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetReport, byMark, changeSubscription, creditCheck, recurringIncome, reminders, revalue, spreadOver } from './budget.js';
import { createBooks } from './books.js';
import { comparePlans, earnedValue, planMachines, workload } from './capacity.js';
import { compareTables } from './checks.js';
import { calculate, calculateFields, fillText, formulaFields, matchColumns } from './formula.js';
import { buyerGroups, cohorts, learnChances, surveyResult } from './insight.js';
import { attendance, classReport } from './learn.js';
import { eInvoice, ibanIsRight, readStatement } from './moneyFiles.js';
import { runWork } from './run.js';
import { billTime, coverage, leaveBalance, leaveDays, payslip, rota, workedHours } from './team.js';
import { createCard, createTill, giveChange, pointsFor, preorders, priceFor, receiptText, refundFor, variants } from './till.js';
import { WORK_TOOLS } from './tools.js';
import { checkDigit, controlChart, convertUnits, inspect, packParcels, pickList, putAway, readBarcode } from './warehouse.js';

/** The same numbers every time, so that a failure can be looked at again. */
const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };

test('price lists give the lowest price that fits this buyer, and the next step', () => {
  const rules = [{ id: 'ten', product: 'pen', least: 10, price: 1.5 }, { id: 'shops', groups: ['shop'], percentOff: 10 }, { id: 'old', product: 'pen', price: 0.1, until: '2026-12-31' }, { id: 'yen', product: 'pen', currency: 'JPY', price: 1 }];
  assert.deepEqual(priceFor({ product: 'pen', price: 2, today: '2027-01-05' }, rules), { price: 2, full: 2, next: { from: 10, price: 1.5 } });
  assert.deepEqual(priceFor({ product: 'pen', price: 2, quantity: 3, group: 'shop', today: '2027-01-05' }, rules), { price: 1.8, full: 2, rule: 'shops', next: { from: 10, price: 1.5 } });
  assert.equal(priceFor({ product: 'pen', price: 2, quantity: 10, group: 'shop', today: '2027-01-05' }, rules).price, 1.5);
  assert.equal(priceFor({ product: 'x', price: 20, cost: 10, today: '2027-01-05' }, [{ id: 'm', percentOnCost: 33, roundTo: 1, plus: -0.01 }]).price, 12.99);
  assert.throws(() => priceFor({ product: 'x', price: 2, today: '2027-01-05' }, [{ id: 'bad' }]), /give a price/);
  assert.equal(variants({ size: ['S', 'M'], colour: ['red', 'blue'] }, [{ size: 'S', colour: 'blue' }]).length, 3);
  assert.throws(() => variants({ a: Array(300).fill('x'), b: Array(300).fill('y') }), /90000 variants/);
});

test('a gift card never goes below nothing, uses what runs out first, and counts an id once', () => {
  const card = createCard({ kind: 'points' });
  card.add({ id: 'a', day: '2027-01-01', amount: 100, until: '2027-03-01' }); card.add({ id: 'b', day: '2027-01-02', amount: 50 });
  assert.equal(card.add({ id: 'c', day: '2027-02-01', amount: -60 }), 90);
  assert.equal(card.add({ id: 'c', day: '2027-02-01', amount: -60 }), 90);
  assert.throws(() => card.add({ id: 'c', day: '2027-02-01', amount: -10 }), /already written/);
  assert.equal(card.balance('2027-03-02'), 50); assert.equal(card.expired('2027-03-02'), 40);
  assert.throws(() => card.add({ id: 'd', day: '2027-03-02', amount: -51 }), /Only 50/);
  assert.deepEqual(createCard({ moves: [{ id: 'g', day: '2027-01-01', amount: 25 }] }).pay(30.5, '2027-01-02'), { fromCard: 25, left: 5.5 });
  assert.throws(() => createCard({ blocked: true, moves: [{ id: 'g', day: '2027-01-01', amount: 25 }] }).add({ id: 'h', day: '2027-01-02', amount: -1 }), /blocked/);
  assert.deepEqual(pointsFor(19.99, 495, [{ name: 'Basic', from: 0, perUnit: 1 }, { name: 'Gold', from: 500, perUnit: 2 }], '2027-01-01'), { level: 'Basic', points: 19, levelAfter: 'Gold' });
});

test('a till is counted against what must be in it', () => {
  const till = createTill({ opened: 50, by: 'Sara' });
  till.add({ id: '1', kind: 'sale', amount: 19.99, tax: 3.19 }); till.add({ id: '2', kind: 'sale', way: 'card', amount: 40 }); till.add({ id: '1', kind: 'sale', amount: 19.99 });
  assert.throws(() => till.add({ id: '3', kind: 'take out', amount: 10 }), /Say why/); assert.throws(() => till.add({ id: '3', kind: 'refund', amount: 100 }), /Only 69.99/);
  const end = till.close({ cash: 69.98, card: 40 });
  assert.deepEqual(end.ways, [{ way: 'cash', expected: 69.99, counted: 69.98, difference: -0.01 }, { way: 'card', expected: 40, counted: 40, difference: 0 }]); assert.equal(end.right, false);
  assert.throws(() => till.add({ id: '9', kind: 'sale', amount: 1 }), /closed/);
  assert.deepEqual(giveChange(12.37, 20, [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05], 'EUR'), { due: 12.35, change: 7.65, pieces: [{ piece: 5, count: 1 }, { piece: 2, count: 1 }, { piece: 0.5, count: 1 }, { piece: 0.1, count: 1 }, { piece: 0.05, count: 1 }] });
  assert.deepEqual(giveChange(700, 1000, undefined, 'JPY').pieces, [{ piece: 100, count: 3 }]);
  assert.deepEqual(giveChange(4, 10, [5, 2, 1], 'EUR', { 5: 1, 2: 3 }).pieces, [{ piece: 2, count: 3 }]);
  assert.match(giveChange(4, 10, [5, 1], 'EUR', { 5: 1 }).cannot!, /drawer/);
  const slip = receiptText({ shop: '茶店', number: 'R-1', at: '2027-01-05', lines: [{ name: 'ہری چائے green tea with a very long name', quantity: 2, total: 9 }], total: 9 }, 24);
  assert.match(slip, /Total +9\.00/); assert.ok(slip.split('\n').filter((line) => !/[^\x00-\x7f]/.test(line)).every((line) => line.length <= 24));
});

test('returns give back exactly what was paid, however the pieces come back', () => {
  const order = (returned: number, refunded: number) => ({ lines: [{ id: 'a', quantity: 3, total: 10, returned }], delivery: 5, refunded });
  let back = 0; for (let one = 0; one < 3; one += 1) back = Number((back + refundFor(order(one, back), [{ id: 'a', quantity: 1 }]).refund).toFixed(2));
  assert.equal(back, 10); assert.equal(refundFor(order(0, 0), [{ id: 'a', quantity: 3 }], { withDelivery: true, fee: 2 }).refund, 13);
  assert.equal(refundFor({ lines: [{ id: 'kg', quantity: 1.5, total: 9 }] }, [{ id: 'kg', quantity: 0.5 }]).refund, 3);
  assert.throws(() => refundFor(order(2, 0), [{ id: 'a', quantity: 2 }]), /1 can still/);
  assert.deepEqual(preorders([{ id: 'late', quantity: 5, at: '2' }, { id: 'first', quantity: 8, at: '1' }, { id: 'small', quantity: 2, at: '3' }], 10, [{ day: '2027-02-01', quantity: 8 }, { day: '2027-03-01', quantity: 2 }]), { taken: [{ id: 'first', quantity: 8, day: '2027-02-01' }, { id: 'small', quantity: 2, day: '2027-03-01' }], refused: ['late'], left: 0 });
});

test('budgets, reminders, foreign money and subscriptions add up', () => {
  const report = budgetReport({ from: '2027-01-01', lines: [{ account: 'Travel', amount: 1200, project: 'A' }] }, [{ account: 'Travel', project: 'A', date: '2027-02-10', amount: 300 }, { account: 'Travel', project: 'A', date: '2027-05-01', amount: 850, promised: true }, { account: 'Travel', project: 'B', date: '2027-02-10', amount: 7 }], '2027-02-28');
  assert.deepEqual([report.lines[0]!.spent, report.lines[0]!.left, report.lines[0]!.planned, report.lines[0]!.state], [300, 50, 200, 'near']); assert.deepEqual(report.withoutBudget, [{ account: 'Travel', amount: 7 }]);
  const late = reminders([{ id: 'i1', party: 'P', due: '2027-01-01', left: 1000, sent: 1 }, { id: 'i2', party: 'P', due: '2027-01-30', left: 10 }, { id: 'i3', party: 'Q', due: '2027-01-01', left: 9, hold: true }], [{ after: 7 }, { after: 14, fee: 5, yearlyInterest: 7.3 }], '2027-02-01');
  assert.deepEqual(late.reminders.map((one) => [one.id, one.level, one.interest, one.total]), [['i1', 2, 6.2, 1011.2]]); assert.deepEqual(late.onHold, ['i3']);
  const value = revalue([{ account: 'Euro bank', currency: 'EUR', amount: 100, bookedAt: 105 }, { account: 'Yen owed', currency: 'JPY', amount: -1000, bookedAt: -7 }], { EUR: 1.1, JPY: 0.0065 });
  assert.equal(value.change, 5.5); const side = (key: 'debit' | 'credit') => value.entry.reduce((sum, one) => sum + ((one as Record<string, unknown>)[key] as number ?? 0), 0); assert.equal(side('debit'), side('credit'));
  assert.throws(() => revalue([{ account: 'x', currency: 'PKR', amount: 1, bookedAt: 1 }], {}), /PKR is missing/);
  assert.deepEqual(changeSubscription({ price: 30 }, { price: 60 }, { from: '2027-04-01', to: '2027-05-01' }, '2027-04-16'), { daysLeft: 15, days: 30, credit: 15, charge: 30, payNow: 15, keepAsCredit: 0, nextFull: 60 });
  const income = recurringIncome([{ id: 'a', monthly: 10 }, { id: 'b', monthly: 20 }, { id: 'c', monthly: 5 }, { id: 'd', monthly: 8 }], [{ id: 'a', monthly: 15 }, { id: 'b', monthly: 12 }, { id: 'c', monthly: 0 }, { id: 'e', monthly: 7 }]);
  assert.deepEqual([income.new, income.more, income.less, income.lost, income.end, income.customersLost], [7, 5, 8, 13, 34, 50]); assert.equal(income.start + income.new + income.more - income.less - income.lost, income.end);
  assert.deepEqual(byMark([{ account: 'Sales', kind: 'income', amount: 100, mark: 'North' }, { account: 'Rent', kind: 'expense', amount: 10 }], { North: 2, South: 1 }).map((one) => one.result), [93.33, -3.33]);
  assert.deepEqual(creditCheck({ limit: 100, owed: 80, oldestDue: '2027-01-01', mostDaysLate: 30 }, 30, '2027-03-01').why.length, 2);
  const months = spreadOver(1000, '2027-01-15', '2027-04-14'); assert.equal(months.length, 4); assert.equal(Number(months.reduce((sum, one) => sum + one.amount, 0).toFixed(2)), 1000);
});

const CAMT = `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>DE89370400440532013000</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">100.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">130.50</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="EUR">50.50</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2027-01-04</Dt></BookgDt><AcctSvcrRef>X1</AcctSvcrRef><NtryDtls><TxDtls><Refs><EndToEndId>INV-7</EndToEndId></Refs><RltdPties><Dbtr><Nm>Müller &amp; Söhne</Nm></Dbtr></RltdPties><RmtInf><Ustrd>Rechnung 7</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">20.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2027-01-05</Dt></BookgDt><AcctSvcrRef>X1</AcctSvcrRef></Ntry><Ntry><Amt Ccy="EUR">9.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>PDNG</Sts><BookgDt><Dt>2027-01-06</Dt></BookgDt></Ntry></Stmt></BkToCstmrStmt></Document>`;
test('bank files are read, and say when lines are missing', () => {
  const camt = readStatement(CAMT);
  assert.deepEqual([camt.kind, camt.account, camt.currency, camt.adds, camt.lines.map((line) => line.amount)], ['camt', 'DE89370400440532013000', 'EUR', true, [50.5, -20]]);
  assert.deepEqual(camt.lines[0], { id: 'X1', date: '2027-01-04', amount: 50.5, text: 'Rechnung 7', party: 'Müller & Söhne', ref: 'INV-7' }); assert.equal(camt.lines[1]!.id, 'X1#2');
  assert.equal(readStatement(CAMT.replace('<Amt Ccy="EUR">20.00', '<Amt Ccy="EUR">21.00')).adds, false);
  const mt = readStatement(':20:START\r\n:25:10020030/1234567\r\n:28C:1/1\r\n:60F:C270101EUR1000,00\r\n:61:2701040104D12,34NTRFNONREF//B77\r\n:86:166?00SEPA?20Strom?21Januar?32Stadtwerke\r\n:61:270105C100,NTRFINV-9\r\n:86:Payment\r\n:62F:C270105EUR1087,66\r\n-');
  assert.deepEqual([mt.adds, mt.lines[0], mt.lines[1]!.ref], [true, { id: 'B77', date: '2027-01-04', amount: -12.34, text: 'Strom Januar', party: 'Stadtwerke' }, 'INV-9']);
  const ofx = readStatement('OFXHEADER:100\n<OFX><CURDEF>USD<ACCTID>99\n<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270104120000[-5:EST]<TRNAMT>-5.25<FITID>f1<NAME>Coffee &amp; Co<MEMO>Card\n</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>94.75<DTASOF>20270105</LEDGERBAL></OFX>');
  assert.deepEqual(ofx.lines, [{ id: 'f1', date: '2027-01-04', amount: -5.25, text: 'Coffee & Co — Card', party: 'Coffee & Co' }]); assert.equal(ofx.closing, 94.75);
  const qif = readStatement("!Type:Bank\nD03/04'27\nT-1,200.50\nPRent\n^\n", { dayFirst: true }); assert.deepEqual([qif.lines[0]!.date, qif.lines[0]!.amount], ['2027-04-03', -1200.5]);
  assert.match(readStatement('!Type:Bank\nD3/4/27\nT-1\n^\n').problems[0]!, /month first/); assert.throws(() => readStatement('a,b\n1,2'), /not a CAMT/);
  assert.equal(ibanIsRight('GB82 WEST 1234 5698 7654 32'), true); assert.equal(ibanIsRight('GB82 WEST 1234 5698 7654 33'), false);
});

test('an e-invoice counts tax by rate, keeps text safe and names what is missing', () => {
  const side = { street: 'S 1', city: 'Berlin', postcode: '10115', country: 'DE', address: '9930:DE123', taxId: 'DE123456789' };
  const made = eInvoice({ number: 'R<1>', date: '2027-01-05', due: '2027-02-05', currency: 'EUR', seller: { name: 'A & B', ...side }, buyer: { name: 'شركة', ...side }, buyerRef: 'X', lines: [{ name: 'a', quantity: 3, price: 0.335, taxPercent: 19 }, { name: 'b', quantity: 1, price: 10, taxPercent: 7 }] });
  assert.deepEqual([made.net, made.tax, made.total, made.missing], [11.01, 0.89, 11.9, []]); assert.match(made.file, /A &amp; B/); assert.match(made.file, /R&lt;1&gt;/); assert.match(made.file, /شركة/);
  const open: string[] = []; for (const tag of made.file.matchAll(/<(\/?)([\w:]+)[^>?]*?(\/?)>/g)) { if (tag[1]) assert.equal(open.pop(), tag[2]); else if (!tag[3]) open.push(tag[2]!); } assert.equal(open.length, 0);
  assert.ok(eInvoice({ number: '1', date: '2027-01-05', currency: 'EUR', seller: { name: 'A', country: 'DE' }, buyer: { name: 'B', country: 'FR' }, lines: [{ name: 'a', quantity: 1, price: 1, taxPercent: 0, category: 'K' }] }).missing.length >= 7);
});

test('units, barcodes, picking and packing', () => {
  const units = { box: [12, 'piece'], pallet: [40, 'box'], kg: [1000, 'g'] } as const;
  assert.equal(convertUnits(1, 'pallet', 'piece', units), 480); assert.equal(convertUnits(13, 'piece', 'box', units, 'up'), 2); assert.throws(() => convertUnits(1, 'kg', 'box', units), /nothing joins/); assert.throws(() => convertUnits(1, 'a', 'b', { a: [2, 'b'], b: [2, 'a'] }), /circle/);
  assert.equal(readBarcode('4006381333931').right, true); assert.equal(readBarcode('4006381333932').right, false); assert.equal(checkDigit('400638133393'), 1);
  const label = readBarcode(']C1010950600013435217270531' + '10AB-123\x1d3103001250');
  assert.deepEqual([label.right, label.product, label.expires, label.batch, label.kilograms], [true, '09506000134352', '2027-05-31', 'AB-123', 1.25]);
  assert.equal(readBarcode('(01)09506000134352(17)270200(21)77').expires, '2027-02-28'); assert.equal(readBarcode('hello').kind, 'text');
  assert.deepEqual(putAway([{ item: 'a', quantity: 10 }], [{ id: 'any', room: 100 }, { id: 'a1', room: 6, for: ['a'] }, { id: 'b1', for: ['b'] }]).moves, [{ item: 'a', place: 'a1', quantity: 6 }, { item: 'a', place: 'any', quantity: 4 }]);
  const pick = pickList([{ id: 'o1', lines: [{ item: 'milk', quantity: 3 }] }, { id: 'o2', lines: [{ item: 'milk', quantity: 4 }, { item: 'tea', quantity: 1 }] }], [{ item: 'milk', place: 'C', quantity: 5, expires: '2027-01-20', walk: 3 }, { item: 'milk', place: 'A', quantity: 1, expires: '2027-01-10', walk: 1 }, { item: 'milk', place: 'B', quantity: 9, expires: '2026-12-01', walk: 2 }], '2027-01-01');
  assert.deepEqual(pick.stops.map((one) => [one.place, one.quantity]), [['A', 1], ['C', 5]]); assert.deepEqual(pick.missing, [{ order: 'o2', item: 'milk', quantity: 1 }, { order: 'o2', item: 'tea', quantity: 1 }]);
  const packed = packParcels([{ id: 'book', quantity: 5, weight: 1, size: [20, 15, 3] }, { id: 'pole', weight: 1, size: [200, 5, 5] }], [{ id: 'S', size: [22, 16, 8], weight: 5, own: 0.1 }, { id: 'L', size: [40, 30, 20], weight: 3, own: 0.3 }]);
  assert.deepEqual(packed.cannot, ['pole']); assert.equal(packed.parcels.reduce((sum, one) => sum + (one.items.book ?? 0), 0), 5); assert.ok(packed.parcels.every((one) => one.weight <= (one.box === 'S' ? 5 : 3)));
  assert.equal(inspect([{ name: 'width', values: [10, 10.1, 9.9, 10, 10.05], least: 9.5, most: 10.5 }]).decision, 'accept'); assert.equal(inspect([{ name: 'w', values: [11], most: 10 }]).decision, 'refuse'); assert.equal(inspect([{ name: 'w' }]).decision, 'not decided');
  assert.equal(controlChart([10, 10.1, 9.9, 10, 10.1, 9.9, 10, 14]).signals.at(-1)!.at, 8); assert.throws(() => controlChart([1, 2]), /8 readings/);
});

test('machines do one thing at a time, in open hours, and every step waits for the one before', () => {
  const next = dice(5), jobs = Array.from({ length: 40 }, (_, index) => ({ id: `j${index}`, by: '2027-02-01', steps: Array.from({ length: 1 + Math.floor(next() * 4) }, () => ({ on: next() < 0.5 ? 'saw' : 'press', minutes: 10 + Math.floor(next() * 600) })) }));
  const plan = planMachines(jobs, [{ id: 'saw', count: 2, hours: 8, perHour: 60 }, { id: 'press', hours: 6, off: [{ from: '2027-01-06', to: '2027-01-08' }] }], { from: '2027-01-04', holidays: ['2027-01-11'] });
  const at = (text: string) => { const [, day, hour, minute] = /^(\S+) \+(\d+)h(\d+)$/.exec(text)!; return Date.parse(day!) / 60_000 + Number(hour) * 60 + Number(minute); };
  for (const machine of ['saw 1', 'saw 2', 'press']) { const mine = plan.plan.filter((one) => one.machine === machine).sort((a, b) => at(a.start) - at(b.start)); mine.slice(1).forEach((one, index) => assert.ok(at(one.start) >= at(mine[index]!.end), `${machine} does two things at once`)); if (machine === 'press') assert.ok(mine.every((one) => !/2027-01-(?:0[678]|09|10|11) /.test(one.start))); }
  for (const job of jobs) { const mine = plan.plan.filter((one) => one.job === job.id).sort((a, b) => a.step - b.step); assert.equal(mine.length, job.steps.length); mine.slice(1).forEach((one, index) => assert.ok(at(one.start) >= at(mine[index]!.end), 'a step began too early')); }
  assert.throws(() => planMachines([{ id: 'x', steps: [{ on: 'oven', minutes: 5 }] }], [{ id: 'saw' }], { from: '2027-01-04' }), /no machine “oven”/);
});

test('workload, earned value and a plan against its first version', () => {
  const load = workload([{ id: 't', person: 'Ana', from: '2027-01-04', to: '2027-01-05', hours: 20 }, { id: 'u', person: 'Zed', from: '2027-01-04', to: '2027-01-05', hours: 1 }], [{ id: 'Ana', hoursPerDay: 8 }], { from: '2027-01-04', to: '2027-01-08' });
  assert.deepEqual([load.people[0]!.usedPercent, load.people[0]!.over.length, load.problems[0]], [50, 2, 'Zed is not in the list of people.']);
  const value = earnedValue([{ id: 'a', from: '2027-01-04', to: '2027-01-08', budget: 1000, done: 40, spent: 500 }], '2027-01-06');
  assert.deepEqual([value.planned, value.earned, value.costIndex, value.timeIndex, value.likelyCost], [600, 400, 0.8, 0.67, 1250]);
  assert.deepEqual(comparePlans([{ id: 'a', start: '2027-01-01', end: '2027-01-05' }, { id: 'b', start: '2027-01-01', end: '2027-01-02' }], [{ id: 'a', start: '2027-01-02', end: '2027-01-09' }, { id: 'c', start: '2027-01-01', end: '2027-01-02' }]), { added: ['c'], removed: ['b'], moved: [{ id: 'a', startMoved: 1, endMoved: 4, longerBy: 3 }], finishMoved: 4 });
});

test('leave is earned, carried over and lost, and each step adds up to what is left', () => {
  const plan = { perYear: 24, carry: 5, carryMonths: 3 }, person = { from: '2026-01-01' };
  const spring = leaveBalance(plan, person, [{ day: '2026-07-01', days: 10 }, { day: '2027-02-01', days: 2 }, { day: '2027-08-01', days: 4 }], '2027-03-31');
  assert.deepEqual([spring.left, spring.carried, spring.earned, spring.taken, spring.lost, spring.planned], [9, 3, 30, 12, 9, 4]);
  const summer = leaveBalance(plan, person, [{ day: '2026-07-01', days: 10 }, { day: '2027-02-01', days: 2 }], '2027-04-30'); assert.deepEqual([summer.carried, summer.lost, summer.left], [0, 12, 8]);
  for (const one of [spring, summer]) { assert.ok(Math.abs(one.steps.reduce((sum, step) => sum + step.change, 0) - one.left) < 0.02); assert.ok(Math.abs(one.earned - one.taken - one.lost - one.left) < 0.02); }
  assert.equal(leaveBalance({ perYear: 20, later: [{ afterYears: 1, perYear: 30 }], every: 'year', when: 'start' }, person, [], '2027-01-01').left, 50);
  assert.equal(leaveBalance({ perYear: 24, most: 6 }, person, [], '2026-12-31').left, 6); assert.match(leaveBalance({ perYear: 12 }, person, [{ day: '2026-01-05', days: 3 }], '2026-01-31').problem!, /More was taken/);
  assert.equal(leaveBalance({ perYear: 24, yearStarts: '04-01', carry: 0 }, person, [], '2026-04-30').left, 2); assert.equal(leaveBalance({ perYear: 24 }, { from: '2026-01-16', share: 0.5 }, [], '2026-01-31').left, 0.52);
  assert.equal(leaveDays('2027-01-01', '2027-01-05', { holidays: ['2027-01-01'] }), 2); assert.equal(leaveDays('2027-01-04', '2027-01-04', {}, 'first'), 0.5); assert.equal(leaveDays('2027-01-04', '2027-01-05', {}, 'both'), 1);
  assert.deepEqual(coverage(['a', 'b', 'c'], [{ person: 'b', from: '2027-01-05', to: '2027-01-05' }], { person: 'a', from: '2027-01-04', to: '2027-01-06' }, 2).short, [{ day: '2027-01-05', there: 1 }]);
});

test('hours over midnight, over a clock change, with breaks and overtime counted once', () => {
  const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'].map((day) => ({ person: 'Ali', in: `${day}T08:00`, out: `${day}T18:30` }));
  const out = workedHours(week, { zone: 'Asia/Karachi', day: 8, week: 40, autoBreak: [{ after: 6, minutes: 30 }] }).people[0]!; assert.deepEqual([out.hours, out.normal, out.overtime], [50, 40, 10]);
  assert.equal(workedHours([{ person: 'N', in: '2027-03-27T22:00', out: '2027-03-28T06:00' }], { zone: 'Europe/Berlin', night: ['22:00', '06:00'] }).people[0]!.hours, 7);
  const bad = workedHours([{ person: 'B', in: '2027-01-04T08:00' }, { person: 'B', in: '2027-01-05T08:00', out: '2027-01-05T07:00' }, { person: 'C', in: '2027-01-04T08:00', out: '2027-01-04T23:00' }, { person: 'C', in: '2027-01-05T05:00', out: '2027-01-05T06:00' }], { leastRest: 11 }); assert.equal(bad.problems.length, 3);
  const bill = billTime([{ person: 'A', project: 'P', day: '2027-01-31', hours: 1.1 }, { person: 'A', project: 'P', day: '2027-02-01', hours: 1 }, { person: 'X', day: '2027-02-01', hours: 1 }, { person: 'A', day: '2027-02-01', hours: 2, billable: false }], [{ person: 'A', perHour: 50 }, { person: 'A', from: '2027-02-01', perHour: 60 }, { project: 'P', perHour: 10 }], { roundUpTo: 15 });
  assert.deepEqual([bill.lines.map((line) => line.amount), bill.withoutRate], [[62.5, 60, 0, 0], ['X']]);
});

test('a rota keeps skills, leave, rest and hours, and says what stays open', () => {
  const next = dice(9), shifts = Array.from({ length: 21 }, (_, index) => ({ id: `s${index}`, day: `2027-01-${String(4 + Math.floor(index / 3)).padStart(2, '0')}`, start: ['06:00', '14:00', '22:00'][index % 3]!, end: ['14:00', '22:00', '06:00'][index % 3]!, needs: 2, ...(next() < 0.3 ? { skill: 'key' } : {}) }));
  const people = Array.from({ length: 10 }, (_, index) => ({ id: `p${index}`, skills: index < 4 ? ['key'] : [], mostHours: 40, ...(index === 5 ? { away: [{ from: '2027-01-04', to: '2027-01-08' }] } : {}), ...(index === 6 ? { not: ['sun', 'sat'] } : {}) })), out = rota(shifts, people);
  assert.equal(out.open, 0, 'enough people are there for every shift');
  for (const one of people) { const mine = shifts.filter((shift) => out.shifts.find((each) => each.id === shift.id)!.people.includes(one.id)), start = (shift: (typeof shifts)[number]) => Date.parse(`${shift.day}T${shift.start}:00Z`) / 3_600_000; assert.ok(mine.length <= 5 && mine.length >= 2); mine.slice(1).forEach((shift, index) => assert.ok(start(shift) - start(mine[index]!) - 8 >= 11)); if (one.id === 'p5') assert.ok(mine.every((shift) => shift.day > '2027-01-08')); if (one.id === 'p6') assert.ok(mine.every((shift) => shift.day < '2027-01-09')); if (!one.skills.length) assert.ok(mine.every((shift) => !shift.skill)); }
  assert.deepEqual(rota([{ id: 'x', day: '2027-01-04', start: '08:00', end: '12:00', skill: 'fly' }], people).shifts[0], { id: 'x', day: '2027-01-04', people: [], missing: 1 });
});

test('formulas work like a spreadsheet and never run code', () => {
  const row = { price: 12, count: 3, name: 'Zoë', due: '2027-01-31', 'Unit cost': 4, tags: ['a', 'b'] }, run = (text: string) => calculate(text, row, '2027-01-10');
  assert.equal(run('=IF({price} > 10, ROUND(price * count * 0.9, 1), 0)'), 32.4); assert.equal(run('1 + 2 * 3 ^ 2 - -4 / 2'), 21); assert.equal(run('0.1 + 0.2'), 0.3); assert.equal(run('[Unit cost] * 2 & " €"'), '8 €'); assert.equal(run('ADDMONTHS(due; 1)'), '2027-02-28'); assert.equal(run('due - TODAY()'), 21); assert.equal(run('due + 1'), '2027-02-01');
  assert.equal(run('SWITCH(name, "zoë", "yes", "no")'), 'yes'); assert.equal(run('IFERROR(1 / 0, "none")'), 'none'); assert.equal(run('CONTAINS(tags, "b") && !ISBLANK(name)'), true); assert.equal(run('ROUND(2.675, 2)'), 2.68); assert.equal(run('ROUND(-2.5)'), -3); assert.equal(run('MONTHS("2027-01-31", "2027-02-28")'), 1);
  assert.throws(() => run('1 / 0'), /divided by nothing/); assert.throws(() => run('constructor("x")'), /no function/); assert.throws(() => run('constructor'), /no field/); assert.throws(() => run('__proto__'), /no field/); assert.throws(() => run('SUM('), /missing at the end/); assert.throws(() => run('price price'), /operator/); assert.throws(() => run('('.repeat(3000)), /too many|missing/); assert.throws(() => run('name * 2'), /not a number/);
  assert.deepEqual(formulaFields('{a} + SUM({b}, c)'), ['a', 'b', 'c']);
  const made = calculateFields([{ price: 2, count: 3 }, { price: 'x', count: 1 }], { withTax: '{total} * 1.2', total: '{price} * {count}' }); assert.equal(made.records[0]!.withTax, 7.2); assert.equal(made.problems.length, 1);
  assert.throws(() => calculateFields([], { a: '{b}', b: '{a}' }), /need each other: a → b → a/);
  assert.deepEqual(fillText('Dear {{first name|friend}}, {{owner.city}} {{x}}', { firstName: '', owner: { city: '<b>Lahore' } }, { html: true }), { text: 'Dear friend, &#60;b&#62;Lahore ', missing: ['x'] });
});

test('columns are matched by name in several languages and by what is in them', () => {
  const fields = [{ id: 'name', must: true }, { id: 'email', type: 'email' }, { id: 'phone', type: 'phone' }, { id: 'amount', type: 'number', must: true }, { id: 'signedUp', label: 'Signed up', type: 'date' }] as const;
  assert.deepEqual(matchColumns(['नाम', 'Correo', 'Betrag', 'Signed-up', 'x'], fields).map, { नाम: 'name', Correo: 'email', Betrag: 'amount', 'Signed-up': 'signedUp' });
  const seen = matchColumns(['Kunde', 'K2'], fields, [{ Kunde: 'Ali', K2: 'ali@example.com' }, { Kunde: 'Eva', K2: 'eva@example.com' }]); assert.equal(seen.map.K2, 'email'); assert.deepEqual(seen.unsure, ['K2']); assert.deepEqual(seen.missing, ['name', 'amount']);
});

test('chances are learned, tested on deals not used for learning, and admit when they do not help', () => {
  const next = dice(3), deals = Array.from({ length: 300 }, () => { const source = next() < 0.5 ? 'friend' : 'advert'; return { won: next() < (source === 'friend' ? 0.85 : 0.15), facts: { source, day: Math.floor(next() * 3) } }; }), told = learnChances(deals, [{ id: 'a', facts: { source: 'advert' } }, { id: 'f', facts: { source: 'friend' } }]);
  assert.deepEqual(told.open.map((one) => one.id), ['f', 'a']); assert.ok(told.open[0]!.percent > 75 && told.open[1]!.percent < 25); assert.equal(told.useful, true); assert.equal(told.open[0]!.why[0]!.fact, 'source');
  assert.equal(learnChances(deals.map((one) => ({ won: next() < 0.5, facts: { day: one.facts.day } })), []).useful, false); assert.throws(() => learnChances([], []), /at least 5/);
  const nps = surveyResult([10, 9, 8, 3].map((score) => ({ score })), 'nps', 8); assert.deepEqual([nps.score, nps.answeredPercent], [25, 50]); assert.equal(surveyResult([{ score: 9 }]).score, null);
  assert.deepEqual(cohorts([{ id: 'a', day: '2026-12-05' }, { id: 'b', day: '2026-12-09' }, { id: 'a', day: '2027-01-02' }, { id: 'c', day: '2027-02-02' }]), [{ month: '2026-12', people: 2, back: [50, 0] }, { month: '2027-02', people: 1, back: [] }]);
  const buyers = buyerGroups([...Array.from({ length: 9 }, () => ({ buyer: 'top', day: '2027-01-09', amount: 100 })), { buyer: 'new', day: '2027-01-08', amount: 5 }, { buyer: 'mid', day: '2026-11-01', amount: 30 }, { buyer: 'old', day: '2025-01-01', amount: 3 }, { buyer: 'gone', day: '2025-02-01', amount: 500 }], '2027-01-10'); assert.deepEqual(Object.fromEntries(buyers.map((one) => [one.buyer, one.group])), { top: 'best', gone: 'win back', mid: 'usual', new: 'new', old: 'asleep' });
});

test('a teacher sees who needs help, and attendance leaves out the excused', () => {
  const marks = ['Ana', 'Ben'].flatMap((learner) => ['1/2', '1/3', '1/4'].map((question) => ({ learner, lesson: 'L1', topic: 'fractions', question, right: learner === 'Ana' }))), report = classReport(marks, ['Ana', 'Ben', 'Cy'], { today: '2027-01-10' });
  assert.deepEqual([report.needHelp, report.notStarted, report.learners[1]!.helpWith, report.lessons[0]!.doneBy], [['Ben'], ['Cy'], ['fractions'], 2]);
  const days = attendance([...['05', '06', '07'].map((day) => ({ person: 'Ben', day: `2027-01-${day}`, is: 'away' as const })), { person: 'Ana', day: '2027-01-05', is: 'excused' as const }, { person: 'Ana', day: '2027-01-06', is: 'late' as const }]); assert.deepEqual([days.ask, days.people[1]!.percent], [['Ben'], 100]);
});

test('two versions of a table: moved numbers and shares are found, and luck is not taken for a change', () => {
  const next = dice(11), rows = (count: number, shift: number, share: number) => Array.from({ length: count }, (_, id) => ({ id, size: next() + next() + shift, kind: next() < share ? 'a' : next() < 0.9 ? 'b' : 'c' })), found = compareTables(rows(500, 0, 0.5), rows(500, 0.5, 0.8), ['size', 'kind']);
  assert.deepEqual(found.moved, ['size', 'kind']); let wrong = 0; for (let round = 0; round < 40; round += 1) wrong += compareTables(rows(300, 0, 0.5), rows(300, 0, 0.5), ['size', 'kind']).moved.length; assert.ok(wrong <= 2, `${wrong} of 80 were luck`);
  const changed = compareTables([{ a: 1, b: 2 }], [{ a: 1, c: 3 }]); assert.deepEqual([changed.added, changed.removed, changed.columns[0]!.moved], [['c'], ['b'], null]);
  // A known value: chi-square of [[30,20],[20,30]] is 4, by luck 0.0455.
  const cells = (a: number, b: number) => [...Array(a).fill({ k: 'x' }), ...Array(b).fill({ k: 'y' })] as Array<{ k: string }>; assert.equal((compareTables(cells(30, 20), cells(20, 30)).columns[0] as { byLuck: number }).byLuck, 0.0455);
});

test('in chat a bank file is read by its name, and goes straight into matching', async () => {
  const access = { person: 'check my bank file', read: async () => { throw new Error('no'); }, files: [{ name: 'Bank.xml', text: CAMT }] };
  assert.match(await runWork([{ tool: 'read_statement', title: 'Reading', args: { file: 'bank.xml' } }], access), /Müller & Söhne/);
  assert.match(await runWork([{ tool: 'match_bank', title: 'Matching', args: { lines: { file: 'Bank.xml' }, items: [{ id: 'INV-7', party: 'Müller & Söhne', amount: 50.5, date: '2027-01-02' }] } }], access), /INV-7/);
  assert.match(await runWork([{ tool: 'read_statement', title: 'Reading', args: { file: 'x.sta' } }], { ...access, files: [] }), /No file is attached/);
});

test('every job answers bad input with a sentence', async () => {
  for (const [name, tool] of Object.entries(WORK_TOOLS)) for (const args of [{}, { items: 'x', lines: {}, from: 5, today: 'soon' }]) try { await tool.run(args as never); } catch (error) { assert.ok(error instanceof Error, name); }
});

test('the ledger reports by branch and holds other currencies', () => {
  const accounts = [{ code: '1', name: 'Bank', kind: 'asset' as const }, { code: '2', name: 'Buyers', kind: 'asset' as const }, { code: '4', name: 'Sales', kind: 'income' as const }, { code: '6', name: 'Rent', kind: 'expense' as const }];
  const books = createBooks({ accounts, entries: [{ id: 'a', date: '2027-01-05', lines: [{ account: '2', foreign: { currency: 'EUR', amount: 100, rate: 1.1 } }, { account: '4', credit: 110, mark: 'North' }] }, { id: 'b', date: '2027-01-06', lines: [{ account: '6', debit: 30, mark: 'South' }, { account: '1', credit: 30 }] }, { id: 'c', date: '2027-01-07', lines: [{ account: '1', foreign: { currency: 'EUR', amount: 33.33, rate: 1.0855 } }, { account: '2', foreign: { currency: 'EUR', amount: -11.11, rate: 1.0855 } }, { account: '2', foreign: { currency: 'EUR', amount: -22.22, rate: 1.0855 } }] }] });
  assert.deepEqual(books.results(), [{ mark: 'North', income: 110, expense: 0, result: 110 }, { mark: 'South', income: 0, expense: 30, result: -30 }]); assert.equal(books.trialBalance().balanced, true);
  assert.deepEqual(books.foreignOpen('2027-01-06'), [{ account: '2', currency: 'EUR', amount: 100, bookedAt: 110 }]); assert.equal(revalue(books.foreignOpen('2027-01-06'), { EUR: 1.2 }).change, 10);
  assert.deepEqual(createBooks({ accounts, entries: books.entries() }).entries(), books.entries()); books.undo('a', '2027-01-08'); assert.equal(books.foreignOpen().find((one) => one.account === '2')!.amount, -33.33);
  assert.throws(() => books.post({ id: 'x', date: '2027-01-09', lines: [{ account: '2', foreign: { currency: 'EUR', amount: 10, rate: 1.1 } }, { account: '4', credit: 12 }] }), /does not balance/); assert.throws(() => books.post({ id: 'y', date: '2027-01-09', lines: [{ account: '2', foreign: { currency: 'EUR', amount: 10, rate: 0 } }, { account: '4', credit: 12 }] }), /rate for EUR/);
});

test('a payslip follows the rules that are given, step by step, and adds up', () => {
  const slip = payslip({ base: 5000, extras: [{ name: 'Travel', amount: 100, taxFree: true }] }, [{ name: 'Pension', percent: 5, beforeTax: true }, { name: 'Health', percent: 8, most: 4000 }, { name: 'Tax', of: 'taxable', yearly: true, free: 12000, steps: [{ from: 0, percent: 10 }, { from: 30000, percent: 20 }] }, { name: 'Employer pension', percent: 10, employer: true }]);
  // Taxable a year: 4750 × 12 − 12000 = 45000, so 3000 + 3000 = 6000, 500 a month.
  assert.deepEqual(slip.lines.map((one) => one.amount), [250, 320, 500, 500]); assert.deepEqual([slip.gross, slip.taken, slip.net, slip.employerCost], [5100, 1070, 4030, 5600]);
  assert.throws(() => payslip({ base: 100 }, [{ name: 'Tax' }]), /give a percentage/); assert.ok(payslip({ base: 10 }, [{ name: 'Loan', amount: 20 }]).problem);
});
