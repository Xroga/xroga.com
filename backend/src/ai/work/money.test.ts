import assert from 'node:assert/strict';
import test from 'node:test';
import { agedDebts, billingDates, createBooks, depreciation, invoiceTotals, loanPlan, matchBank, nextNumber, paymentPlan, rateDifference, spreadPayment } from './books.js';
import { addMonths, inZone, moment, repeatDays, workCalendar, zonedMoment } from './dates.js';
import { currencyDigits, fromMinor, shareOut, toMinor } from './money.js';

test('money: rounds as written, knows each currency, and parts add up', () => {
  assert.equal(toMinor(1.005), 101); assert.equal(toMinor(-1.005), -101); assert.equal(toMinor('1,234.50'), 123450); assert.equal(toMinor(4.35), 435);
  assert.equal(currencyDigits('JPY'), 0); assert.equal(currencyDigits('KWD'), 3); assert.equal(fromMinor(toMinor(0.1) + toMinor(0.2)), 0.3);
  assert.deepEqual(shareOut(100, [1, 1, 1]), [34, 33, 33]); assert.deepEqual(shareOut(-100, [1, 1, 1]), [-34, -33, -33]); assert.deepEqual(shareOut(10, [0, 0]), [5, 5]);
  for (let round = 0; round < 300; round += 1) { const total = Math.floor(Math.random() * 1e6), weights = Array.from({ length: 1 + (round % 9) }, () => Math.random() * 50); assert.equal(shareOut(total, weights).reduce((a, b) => a + b, 0), total); }
  assert.throws(() => toMinor('abc'), /not an amount/); assert.throws(() => toMinor(''), /not an amount/); assert.throws(() => toMinor(1e20), /too large/); assert.throws(() => currencyDigits('12'), /not a currency/);
});

test('days: months keep their day, clocks change, and weeks may begin elsewhere', () => {
  assert.deepEqual(billingDates({ start: '2027-01-31', every: 'month', count: 4 }), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.deepEqual(repeatDays({ start: '2027-01-06', every: 'week', step: 2, on: ['mon', 'wed'], count: 4 }), ['2027-01-06', '2027-01-18', '2027-01-20', '2027-02-01']);
  assert.deepEqual(repeatDays({ start: '2027-01-01', every: 'day', until: '2027-01-04', skip: ['2027-01-02'] }), ['2027-01-01', '2027-01-03', '2027-01-04']);
  const gulf = workCalendar({ workdays: ['sun', 'mon', 'tue', 'wed', 'thu'], holidays: ['2027-01-03'] });
  assert.equal(gulf.add('2026-12-31', 1), '2027-01-04'); assert.equal(gulf.count('2026-12-31', '2027-01-04'), 2);
  assert.throws(() => workCalendar({ workdays: ['nonday'] }), /not a day of the week/); assert.throws(() => addMonths('2027-02-30', 1), /not a date/);
  // London, 28 March 2027: 01:00 becomes 02:00. 31 October: 01:30 happens twice.
  assert.equal(new Date(zonedMoment('2027-03-28', 90, 'Europe/London')).toISOString(), '2027-03-28T01:30:00.000Z');
  assert.equal(new Date(zonedMoment('2027-10-31', 90, 'Europe/London')).toISOString(), '2027-10-31T00:30:00.000Z');
  assert.equal(inZone(moment('2027-06-01T09:00', 'Asia/Karachi'), 'America/New_York').time, '00:00');
  assert.throws(() => zonedMoment('2027-01-01', 0, 'Mars/Base'), /not a time zone/);
});

test('invoice: discounts, included, fixed, compound and withheld tax', () => {
  const plain = invoiceTotals({ lines: [{ name: 'Tea', quantity: 3, price: 19.99, taxes: [{ name: 'VAT', rate: 20 }] }, { name: 'Book', price: 10 }], discountPercent: 10 });
  assert.equal(plain.discount, 7); assert.equal(plain.net, 62.97); assert.equal(plain.total, Number((plain.net + plain.tax).toFixed(2)));
  const inside = invoiceTotals({ lines: [{ name: 'Lamp', price: 121 }], taxes: [{ name: 'IVA', rate: 21, kind: 'included' }] });
  assert.deepEqual([inside.net, inside.tax, inside.total], [100, 21, 121]);
  const layered = invoiceTotals({ lines: [{ name: 'Room', quantity: 2, price: 100 }], taxes: [{ name: 'GST', rate: 5 }, { name: 'City', rate: 3, kind: 'fixed' }, { name: 'PST', rate: 10, kind: 'compound' }, { name: 'TDS', rate: 10, kind: 'withheld' }] });
  assert.deepEqual([layered.net, layered.tax, layered.withheld, layered.total, layered.due], [200, 37.6, 20, 237.6, 217.6]);
  const each = { lines: Array.from({ length: 3 }, (_, i) => ({ name: String(i), price: 0.33 })), taxes: [{ name: 'V', rate: 19 }] };
  assert.equal(invoiceTotals({ ...each, rounding: 'line' }).tax, 0.18); assert.equal(invoiceTotals({ ...each, rounding: 'total' }).tax, 0.19);
  assert.equal(invoiceTotals({ ...each, rounding: 'total' }).lines.reduce((sum, line) => sum + Math.round(line.tax * 100), 0), 19);
  assert.equal(invoiceTotals({ currency: 'JPY', lines: [{ name: 'x', price: 99, quantity: 3 }], taxes: [{ name: '消費税', rate: 10 }] }).total, 327);
  assert.equal(invoiceTotals({ lines: [{ name: 'Return', quantity: -1, price: 50 }], taxes: [{ name: 'V', rate: 20 }] }).total, -60);
  assert.throws(() => invoiceTotals({ lines: [] }), /at least one line/); assert.throws(() => invoiceTotals({ lines: [{ name: 'a', price: 5 }], discount: 6 }), /more than the invoice/); assert.throws(() => invoiceTotals({ lines: [{ name: 'a', price: Number.NaN }] }), /numbers/);
});

test('payment terms: the parts add up and fall on the right days', () => {
  const plan = paymentPlan(100, '2027-01-15', [{ percent: 33.33 }, { percent: 33.33, days: 30 }, { after: 'next-month-end' }], 'USD', { percent: 2, days: 10 });
  assert.deepEqual(plan, { parts: [{ due: '2027-01-15', amount: 33.33 }, { due: '2027-02-14', amount: 33.33 }, { due: '2027-02-28', amount: 33.34 }], early: { until: '2027-01-25', pay: 98 } });
  assert.equal(paymentPlan(10, '2027-01-20', [{ onDay: 15 }]).parts[0]!.due, '2027-02-15');
  assert.throws(() => paymentPlan(100, '2027-01-01', [{ percent: 120 }, {}]), /more than the invoice/);
});

test('books: balance or are refused, count once, are taken back and closed', () => {
  const books = createBooks({ accounts: [{ code: '1000', name: 'Bank', kind: 'asset', cash: true }, { code: '1100', name: 'Customers', kind: 'asset' }, { code: '3000', name: 'Capital', kind: 'equity' }, { code: '4000', name: 'Sales', kind: 'income' }, { code: '5000', name: 'Rent', kind: 'expense' }] });
  books.post({ id: 'a', date: '2027-01-01', lines: [{ account: '1000', debit: 1000 }, { account: '3000', credit: 1000 }] });
  books.post({ id: 'b', date: '2027-01-10', lines: [{ account: '1100', debit: 500.1 }, { account: '4000', credit: 500.1 }] });
  books.post({ id: 'c', date: '2027-01-20', lines: [{ account: '1000', debit: 500.1 }, { account: '1100', credit: 500.1 }] });
  books.post({ id: 'd', date: '2027-02-01', lines: [{ account: '5000', debit: 300 }, { account: '1000', credit: 300 }] });
  books.post({ id: 'd', date: '2027-02-01', lines: [{ account: '5000', debit: 300 }, { account: '1000', credit: 300 }] });
  assert.equal(books.entries().length, 4);
  assert.throws(() => books.post({ id: 'd', date: '2027-02-01', lines: [{ account: '5000', debit: 301 }, { account: '1000', credit: 301 }] }), /already in the books/);
  assert.throws(() => books.post({ id: 'e', date: '2027-02-01', lines: [{ account: '5000', debit: 300 }, { account: '1000', credit: 299 }] }), /does not balance.*1 USD/);
  assert.throws(() => books.post({ id: 'e', date: '2027-02-01', lines: [{ account: '9', debit: 1 }, { account: '1000', credit: 1 }] }), /no account/);
  assert.deepEqual([books.profitAndLoss('2027-01-01', '2027-01-31').profit, books.profitAndLoss().profit], [500.1, 200.1]);
  const sheet = books.balanceSheet('2027-01-15'); assert.equal(sheet.balanced, true); assert.equal(sheet.totalAssets, 1500.1);
  assert.deepEqual(books.cashFlow('2027-02-01'), { opening: 1500.1, rows: [{ code: '5000', name: 'Rent', amount: -300 }], change: -300, closing: 1200.1 });
  assert.equal(books.trialBalance().balanced, true);
  books.undo('d', '2027-02-02'); books.undo('d', '2027-02-03');
  assert.equal(books.entries().length, 5); assert.equal(books.account('5000').balance, 0); assert.throws(() => books.undo('d-undone', '2027-02-04'), /already takes/);
  books.close('2027-01-31'); assert.throws(() => books.post({ id: 'f', date: '2027-01-31', lines: [{ account: '5000', debit: 3 }, { account: '1000', credit: 3 }] }), /closed up to/);
  const again = createBooks({ accounts: [{ code: '1000', name: 'Bank', kind: 'asset' }, { code: '1100', name: 'C', kind: 'asset' }, { code: '3000', name: 'Capital', kind: 'equity' }, { code: '4000', name: 'S', kind: 'income' }, { code: '5000', name: 'R', kind: 'expense' }], entries: books.entries(), closedUntil: '2027-01-31' });
  assert.deepEqual(again.entries(), books.entries());
});

test('debts, payments and numbers', () => {
  const items = [{ id: '1', party: 'A', date: '2027-01-01', due: '2027-01-31', amount: 100 }, { id: '2', party: 'A', date: '2027-01-01', due: '2027-04-10', amount: 50 }, { id: '3', party: 'B', date: '2026-01-01', amount: 70, paid: 20 }];
  const aged = agedDebts(items, '2027-03-02');
  assert.deepEqual(aged.columns, ['Not due', '1-30', '31-60', '61-90', 'Over 90']);
  assert.deepEqual(aged.rows, [{ party: 'A', amounts: [50, 100, 0, 0, 0], total: 150 }, { party: 'B', amounts: [0, 0, 0, 0, 50], total: 50 }]);
  assert.equal(agedDebts([items[0]!], '2027-05-01').rows[0]!.amounts[3], 100);
  assert.deepEqual(spreadPayment(130, items, ['2']), { parts: [{ id: '2', amount: 50, settled: true }, { id: '3', amount: 50, settled: true }, { id: '1', amount: 30, settled: false }], credit: 0 });
  assert.equal(nextNumber('INV-{YYYY}-{0000}', '2027-01-02', ['INV-2026-0044', 'INV-2027-0009', 'INV-2027-x']), 'INV-2027-0010'); assert.equal(nextNumber('{000}', '2027-01-01', ['999']), '1000');
});

test('bank: a number wins, equal amounts are not guessed, and several invoices may be paid at once', () => {
  const items = [{ id: 'INV-1', party: 'Müller GmbH', date: '2027-01-01', amount: 100 }, { id: 'INV-2', party: 'Ali Traders', date: '2027-01-01', amount: 100 }, { id: 'INV-3', party: 'Sana Khan', date: '2027-01-02', amount: 40 }, { id: 'INV-4', party: 'Sana Khan', date: '2027-01-03', amount: 25.5 }, { id: 'INV-5', party: 'Chen', date: '2027-01-03', amount: 77 }, { id: 'INV-6', party: 'X', date: '2027-01-03', amount: 9 }, { id: 'INV-7', party: 'Y', date: '2027-01-03', amount: 9 }];
  const found = matchBank([{ id: 'b0', date: '2027-01-05', amount: 100, text: 'transfer' }, { id: 'b1', date: '2027-01-05', amount: 100, text: 'MULLER ref inv 1' }, { id: 'b2', date: '2027-01-06', amount: 65.5, text: 'sana khan' }, { id: 'b3', date: '2027-01-06', amount: 77 }, { id: 'b4', date: '2027-01-06', amount: 9 }, { id: 'b5', date: '2027-01-06', amount: 12 }], items);
  assert.deepEqual(Object.fromEntries(found.matched.map((one) => [one.line, one.items])), { b1: ['INV-1'], b0: ['INV-2'], b2: ['INV-3', 'INV-4'], b3: ['INV-5'] });
  assert.deepEqual(found.unsure.map((one) => [one.line, one.could]), [['b4', ['INV-6', 'INV-7']]]); assert.deepEqual(found.unmatched, ['b5']); assert.deepEqual(found.open, ['INV-6', 'INV-7']);
});

test('assets and loans end at exactly what they should', () => {
  const part = depreciation({ cost: 1000, left: 100, years: 3, start: '2027-04-15' });
  assert.deepEqual(part.map((row) => row.loss), [225, 300, 300, 75]); assert.equal(part.at(-1)!.value, 100); assert.equal(part[0]!.ends, '2027-12-31');
  assert.deepEqual(depreciation({ cost: 10000, years: 5, start: '2027-01-01', method: 'declining' }).map((row) => row.loss), [4000, 2400, 1440, 1080, 1080]);
  assert.deepEqual(depreciation({ cost: 600, years: 3, start: '2027-01-01', method: 'years-digits' }).map((row) => row.loss), [300, 200, 100]);
  const loan = loanPlan({ amount: 20000, yearlyRate: 7.5, months: 36, start: '2027-01-31' });
  assert.equal(loan.payment, 622.12); assert.equal(loan.rows.at(-1)!.left, 0); assert.equal(loan.rows[0]!.date, '2027-02-28'); assert.equal(Math.round(loan.rows.reduce((sum, row) => sum + row.principal * 100, 0)), 2000000);
  assert.ok(loanPlan({ amount: 20000, yearlyRate: 7.5, months: 36, start: '2027-01-31', extra: 200 }).months < 30); assert.equal(loanPlan({ amount: 100, yearlyRate: 0, months: 3, start: '2027-01-01' }).rows.at(-1)!.payment, 33.34);
  assert.equal(rateDifference(1000, 1.1, 1.08), -20); assert.throws(() => loanPlan({ amount: 0, yearlyRate: 1, months: 1, start: '2027-01-01' }), /above zero/);
});
