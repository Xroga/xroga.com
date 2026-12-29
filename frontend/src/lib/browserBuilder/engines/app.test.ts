import assert from 'node:assert/strict';
import test from 'node:test';
import { appSql, createAppData, readApp, readField } from './appData';
import { blueprint, blueprintKinds } from './blueprints';
import { calendarFile } from './appMore';
import { chatSql } from './realtime';

const at = () => '2026-12-26T10:00:00.000Z';
const made = (name: string) => { const data = createAppData(blueprint(name), { now: at }); data.sample(); return data; };
const first = (data: ReturnType<typeof made>, kind: string) => data.list(kind).at(-1)!;

test('every ready definition reads, seeds valid records, and works out its home screen', () => {
  assert.equal(blueprintKinds.length, 13);
  for (const name of blueprintKinds) {
    const data = made(name);
    for (const kind of data.app.kinds) {
      for (const row of data.state.records[kind.id] ?? []) assert.deepEqual(data.check(kind.id, row, row.id), [], `${name}.${kind.id}`);
      for (const field of kind.fields.filter((one) => one.formula)) for (const row of data.list(kind.id)) assert.notEqual(row[field.id], '', `${name}.${kind.id}.${field.id}`);
      for (const action of kind.actions) { if (action.make) assert.ok(data.app.kinds.some((one) => one.id === action.make!.kind), `${name}: ${action.label}`); }
    }
    for (const tile of data.app.home ?? []) assert.doesNotThrow(() => data.tile(tile), `${name}: ${tile.title}`);
    assert.match(appSql(blueprint(name)), /enable row level security/);
  }
});

test('an invoice adds up, is paid once, and a journal entry must balance', () => {
  const data = made('accounting'), invoice = first(data, 'invoices');
  assert.equal(invoice.total, 450); assert.equal(invoice.owed, 450);
  const shown = (name: string) => data.show(data.kindOf('invoices').fields.find((field) => field.id === name)!, invoice[name]);
  assert.equal(shown('owed'), '$450.00'); assert.equal(shown('tax'), '$0.00');
  const paid = data.act('invoices', invoice.id, 'Record a payment');
  assert.deepEqual(paid.problems, []);
  assert.equal(data.full('invoices', invoice.id)!.owed, 0);
  assert.equal(data.actionsFor('invoices', data.full('invoices', invoice.id)!).length, 0);
  const [bank, sales] = data.list('accounts').reverse();
  assert.match(data.add('entries', { memo: 'x', lines: [{ account: bank!.id, debit: 10 }, { account: sales!.id, credit: 9.99 }] }).problems[0]!.text, /differ by 0.01/);
  assert.deepEqual(data.add('entries', { memo: 'x', lines: [{ account: bank!.id, debit: 0.3 }, { account: sales!.id, credit: 0.1 }, { account: sales!.id, credit: 0.2 }] }).problems, []);
  assert.match(data.add('invoices', { number: 'inv-001', customer: invoice.customer, date: '2026-12-26' }).problems[0]!.text, /already used/);
});

test('goods move with orders, and a shortage moves nothing', () => {
  const data = made('inventory'), sale = first(data, 'sales'), purchase = first(data, 'purchases');
  const stock = () => data.list('products').at(-1)!.stock;
  assert.deepEqual(data.act('sales', sale.id, 'Deliver from stock').problems, []);
  assert.equal(stock(), 34);
  assert.deepEqual(data.act('purchases', purchase.id, 'Receive into stock').problems, []);
  assert.equal(stock(), 54);
  const big = data.add('sales', { number: 'SO-2', customer: sale.customer, items: [{ product: purchase.items && (purchase.items as Array<{ product: string }>)[0]!.product, qty: 999, price: 1 }] }).record!;
  data.change('sales', big.id, { stage: 'Confirmed' });
  assert.match(data.act('sales', big.id, 'Deliver from stock').problems[0]!.text, /not enough/);
  assert.equal(stock(), 54);
  assert.equal(data.full('sales', big.id)!.stage, 'Confirmed');
});

test('roles hold in the data: own records, no other kinds, moves only for who may', () => {
  const data = made('hr');
  data.signAs({ id: 'e1', name: 'Eve', role: 'employee' });
  assert.equal(data.list('leave').length, 0);
  const asked = data.add('leave', { reason: 'Trip', from: '2027-01-04', to: '2027-01-05', days: 2 }).record!;
  assert.equal(data.list('leave').length, 1);
  assert.equal(data.list('staff').length, 0);
  assert.match(data.change('leave', asked.id, { stage: 'Approved' }).problems[0]!.text, /may not/);
  data.signAs({ id: 'm1', name: 'Max', role: 'manager' });
  assert.deepEqual(data.change('leave', asked.id, { stage: 'Approved' }).problems, []);
  assert.match(data.change('leave', asked.id, { stage: 'Refused' }).problems[0]!.text, /cannot go/);
  assert.match(data.remove('leave', asked.id).problems[0]!.text, /may not/);
  assert.deepEqual(data.add('candidates', { name: 'A', job: 'B' }).problems, []);
  data.signAs({ id: 'n', name: 'Nobody', role: 'none' });
  assert.equal(data.list('candidates').length, 0);
});

test('a time cannot be booked twice, a cancelled one can', () => {
  const data = made('booking'), service = data.list('services').at(-1)!.id, colour = data.list('services')[0]!.id, who = data.list('people').at(-1)!.id;
  const book = (time: string, what = service) => data.add('bookings', { service: what, with: who, date: '2027-02-01', time, name: 'A', phone: '12345' });
  const one = book('10:00', colour).record!;
  assert.match(book('11:00').problems[0]!.text, /already taken/);
  assert.deepEqual(book('11:30').problems, []);
  data.change('bookings', one.id, { stage: 'Cancelled' });
  assert.deepEqual(book('10:30').problems, []);
});

test('deleting can be undone, a needed link is kept, rules fire once', () => {
  const data = made('projects'), project = first(data, 'projects');
  assert.match(data.remove('projects', project.id).problems[0]!.text, /still use it/);
  const task = first(data, 'tasks'), before = data.list('tasks').length;
  data.remove('tasks', task.id).undo!();
  assert.equal(data.list('tasks').length, before);
  const crm = made('crm'), deal = first(crm, 'deals');
  crm.change('deals', deal.id, { stage: 'Won' });
  crm.change('deals', deal.id, { value: 9000 });
  assert.equal(crm.state.notices.length, 1);
  const lead = first(crm, 'leads'), deals = crm.list('deals').length;
  assert.deepEqual(crm.act('leads', lead.id, 'Convert to contact and deal').problems, []);
  assert.equal(crm.list('deals').length, deals + 1);
  assert.equal(crm.actionsFor('leads', crm.full('leads', lead.id)!).length, 0);
});

test('tables go out and come in again, with quotes, commas, other letters and no formulas for a spreadsheet', () => {
  const data = made('crm');
  data.add('contacts', { name: 'محمد "Mo", Jr.', email: 'mo@example.com' });
  data.add('contacts', { name: '=HYPERLINK("x")' });
  const csv = data.toCsv('contacts');
  assert.match(csv, /"محمد ""Mo"", Jr\."/); assert.match(csv, /'=HYPERLINK/);
  const other = createAppData(blueprint('crm'), { now: at }), read = other.fromCsv('contacts', csv);
  // The sample contact names a company the new app does not have, and says so instead of losing it.
  assert.equal(read.refused.length, 1); assert.match(read.refused[0]!.why, /Company/); assert.ok(other.list('contacts').some((row) => row.name === 'محمد "Mo", Jr.'));
  assert.match(other.fromCsv('contacts', 'Name,Email\n,x@example.com\nB,nope').refused.map((one) => one.why).join(' '), /needed.*not an email/);
});

test('changes add, replace and take away, and what pointed at a removed kind goes with it', () => {
  const spec = blueprint('crm', { name: 'Gym members', kinds: { companies: null, contacts: { fields: { plan: 'choice:Monthly|Yearly', title: null } } }, roles: { viewer: null } });
  const app = readApp(spec), contacts = app.kinds.find((one) => one.id === 'contacts')!;
  assert.ok(!app.kinds.some((one) => one.id === 'companies'));
  assert.deepEqual(contacts.fields.map((one) => one.id).filter((id) => ['plan', 'title', 'company'].includes(id)), ['plan']);
  assert.ok(!('viewer' in app.roles));
  assert.throws(() => blueprint('nothing'), /There are: crm/);
  assert.throws(() => readApp({ name: 'x', kinds: { a: { fields: { b: 'link:gone' } } } }), /not a kind/);
  assert.throws(() => readField('owner', 'text'), /cannot be a field name/);
  assert.deepEqual(readField('mail', 'email!*'), { ...readField('mail', 'email'), required: true, unique: true });
});

test('the database script gives each role only what it has, and the public only what the visitor has', () => {
  const sql = appSql(blueprint('booking'));
  assert.match(sql, /'bookings', 'visitor', 'bookings', 'add'/);
  assert.doesNotMatch(sql, /'visitor', 'bookings', 'see'/);
  assert.match(sql, /create unique index if not exists app_slot_bookings_bookings/);
  assert.match(sql, /<> 'Cancelled'/);
  assert.match(appSql(blueprint('shop', { name: "O'Brien's" })), /o-brien-s/);
});

test('what comes round is made once, what is due is listed, duplicates become one without losing anything', () => {
  let today = '2026-12-26';
  const data = createAppData(blueprint('accounting'), { now: () => `${today}T10:00:00.000Z` });
  data.sample();
  const customer = data.list('customers')[0]!.id;
  data.add('invoices', { number: 'R-1', customer, date: '2026-12-26', repeats: 'Monthly', next: '2027-01-26', items: [{ what: 'Rent', qty: 1, price: 100 }] });
  assert.equal(data.repeats(), 0);
  today = '2027-02-27';
  assert.equal(data.repeats(), 2); assert.equal(data.repeats(), 0);
  const rent = data.list('invoices').filter((row) => String(row.number).startsWith('R-1'));
  assert.deepEqual(rent.map((row) => [row.number, row.date, row.repeats]).reverse(), [['R-1', '2026-12-26', ''], ['R-1 2027-01-26', '2027-01-26', ''], ['R-1 2027-02-26', '2027-02-26', 'Monthly']]);
  assert.ok(data.due().some((one) => one.row.number === 'INV-001' && one.late));
  const crm = made('crm'), first = crm.list('contacts')[0]!;
  const twin = crm.add('contacts', { name: 'Sam Example', email: 'SAM@example.com', phone: '+1 555 0100' }).record!;
  crm.add('calls', { subject: 'Hello', contact: twin.id });
  assert.equal(crm.duplicates('contacts').length, 1);
  assert.deepEqual(crm.merge('contacts', [first.id, twin.id]).problems, []);
  assert.equal(crm.list('contacts').length, 1); assert.equal(crm.list('contacts')[0]!.phone, '+1 555 0100'); assert.equal(crm.list('calls')[0]!.contact, first.id);
  assert.ok(crm.search('sam').length >= 1); assert.ok(crm.activity(3).length === 3);
  assert.equal(crm.addField('contacts', 'Birthday', 'date'), '');
  assert.match(crm.addField('contacts', 'birthday', 'date'), /cannot be used/);
  const again = createAppData(blueprint('crm'), { now: at, state: JSON.parse(JSON.stringify(crm.state)) });
  assert.ok(again.kindOf('contacts').fields.some((field) => field.id === 'Birthday'));
  again.signAs({ id: 's', name: 'S', role: 'sales' });
  assert.equal(again.addField('contacts', 'Other', 'text'), 'Only an admin adds fields.');
});

test('an accepted estimate becomes an invoice with its lines, and a credit note lowers what is owed', () => {
  const data = made('accounting'), customer = data.list('customers')[0]!.id;
  const estimate = data.add('estimates', { number: 'Q-1', customer, items: [{ what: 'Work', qty: 3, price: 10 }] }).record!;
  data.change('estimates', estimate.id, { stage: 'Accepted' });
  const result = data.act('estimates', estimate.id, 'Make the invoice');
  assert.deepEqual(result.problems, []);
  assert.equal(data.full('invoices', result.made!.id)!.total, 30);
  data.add('creditNotes', { number: 'CN-1', invoice: result.made!.id, amount: 5, reason: 'Discount' });
  assert.equal(data.full('invoices', result.made!.id)!.owed, 25);
});

test('a day somebody is away is not offered or taken', () => {
  const data = made('booking'), person = data.list('people')[0]!.id, service = data.list('services')[0]!.id;
  data.add('timeOff', { with: person, from: '2027-01-04', to: '2027-01-06' });
  const book = (date: string) => data.add('bookings', { service, with: person, date, time: '10:00', name: 'A', phone: '+1 555 0101' }).problems.map((problem) => problem.text);
  assert.deepEqual(book('2027-01-05'), ['That person is away that day.']);
  assert.deepEqual(book('2027-01-07'), []);
});

test('locked fields, a full column, votes, watching, mentions, favourites, copies, versions and moving dates', () => {
  const data = made('projects'), project = data.list('projects')[0]!.id;
  data.state.people.push({ id: 'm', name: 'Mo', role: 'member' }, { id: 'n', name: 'Nia', role: 'member' });
  const task = data.list('tasks').find((row) => row.stage === 'To do')!;
  data.signAs({ id: 'm', name: 'Mo', role: 'member' });
  data.toggle('tasks', task.id, 'watchers'); data.toggle('tasks', task.id, 'votes'); data.star('tasks', task.id);
  assert.equal(data.stars().length, 1); assert.deepEqual(data.full('tasks', task.id)!.votes, ['m']);
  data.signAs({ id: 'n', name: 'Nia', role: 'member' });
  assert.equal(data.stars().length, 0);
  data.note('tasks', task.id, 'Please look @mo');
  data.signAs({ id: 'm', name: 'Mo', role: 'member' });
  assert.ok(data.notices().some((notice) => notice.text.includes('@Mo')));
  data.signAs({ id: 'owner', name: 'Owner', role: 'admin' });
  for (let at = 0; at < 6; at += 1) data.add('tasks', { title: `t${at}`, project, stage: 'Doing' });
  assert.match(data.change('tasks', task.id, { stage: 'Doing' }).problems[0]!.text, /full/);
  const moved = data.shift('tasks', task.id, 3);
  assert.deepEqual(moved.problems, []);
  assert.equal(data.full('tasks', task.id)!.start, '2026-12-31');
  data.add('tasks', { title: 'Child', project, parent: task.id });
  assert.ok(data.tree('tasks').some((one) => one.depth === 1));
  const copy = data.clone('projects', project).record!;
  assert.equal(data.list('tasks', { rule: { field: 'project', test: 'is', value: copy.id } }).length, data.list('tasks', { rule: { field: 'project', test: 'is', value: project } }).length);
  const page = data.add('pages', { title: 'How', text: 'first' }).record!;
  data.change('pages', page.id, { text: 'second' });
  const earlier = page.history.findIndex((entry) => entry.was?.text === 'first');
  data.restore('pages', page.id, earlier, 'text');
  assert.equal(data.full('pages', page.id)!.text, 'first');
  const locked = createAppData({ name: 'L', roles: { admin: { can: '*' }, clerk: { can: { items: 'see edit add' } } }, kinds: { items: { fields: { name: 'text!', price: { type: 'money', lock: ['clerk'] } } } } }, { now: at });
  const item = locked.add('items', { name: 'a', price: 5 }).record!;
  locked.signAs({ id: 'c', name: 'C', role: 'clerk' });
  locked.change('items', item.id, { name: 'b', price: 1 });
  assert.equal(locked.full('items', item.id)!.price, 5); assert.equal(locked.full('items', item.id)!.name, 'b');
});

test('a thing cannot be hired twice over the same days, and a letter takes the record’s own words', () => {
  const data = made('rental'), item = data.list('items')[0]!.id, hirer = data.list('hirers')[0]!.id;
  const hire = (number: string, from: string, to: string) => data.add('hires', { number, item, hirer, from, to }).problems.map((problem) => problem.text);
  assert.deepEqual(hire('H1', '2027-02-01', '2027-02-05'), []);
  assert.deepEqual(hire('H2', '2027-02-05', '2027-02-08'), ['It is already taken for some of those days.']);
  assert.deepEqual(hire('H3', '2027-02-06', '2027-02-08'), []);
  assert.match(data.fillIn('hires', data.list('hires').at(-1)!.id, 'Hello {hirer}, {item} {nothing}'), /^Hello Alex Example, (Pressure washer|Ladder 6 m) \{nothing\}$/);
});

test('a calendar file carries a reminder, and the chat script keeps a visitor to their own room', () => {
  const file = calendarFile('Booking: Ana, cut', '2027-03-04', '9:30', 'a;b\nc');
  assert.match(file, /DTSTART:20270304T093000\r\n/); assert.match(file, /SUMMARY:Booking: Ana\\, cut/); assert.match(file, /DESCRIPTION:a\\;b\\nc/); assert.match(file, /TRIGGER:-PT1H/);
  assert.match(calendarFile('x', '2027-03-04'), /DTSTART;VALUE=DATE:20270304/);
  assert.match(chatSql(), /enable row level security[\s\S]*room = \(select auth\.uid\(\)\)::text/);
});
