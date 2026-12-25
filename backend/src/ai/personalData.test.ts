import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builderTables } from './builderTables.js';
import { DataEngine } from './dataEngine.js';
import type { DataSession } from './dataFiles.js';
import { coverPersonal, personalColumns } from './personalData.js';

const kinds = (name: string, values: Array<string | number>) => personalColumns([name], values.map((value) => [value])).map((item) => item.what);
// Numbers published for testing, or made here to fit the rule.
const CARDS = ['4242 4242 4242 4242', '5555-5555-5555-4444', '378282246310005', '6011111111111117', '4000056655665556'];

test('numbers count only when their own check digits are right', () => {
  assert.deepEqual(kinds('ref', CARDS), ['payment card numbers']);
  assert.deepEqual(kinds('ref', ['4242424242424241', '5555555555554443', '6011111111111116', '4000056655665555', '4000056655665554']), []);
  assert.deepEqual(kinds('acc', ['GB82 WEST 1234 5698 7654 32', 'DE89370400440532013000', 'FR1420041010050500013M02606', 'NL91ABNA0417164300']), ['bank account numbers (IBAN)']);
  assert.deepEqual(kinds('x', ['529.982.247-25', '111.444.777-35', '123.456.789-09', '987.654.321-00']), ['Brazilian CPF numbers']);
  assert.deepEqual(kinds('x', ['12345678Z', '00000000T', 'X1234567L', '87654321X']), ['Spanish DNI or NIE numbers']);
  assert.deepEqual(kinds('x', ['S1234567D', 'T0000001E', 'F1234567N', 'S0000001I']), ['Singapore NRIC numbers']);
  assert.deepEqual(kinds('aadhaar', ['2341 2341 2346']), ['Aadhaar numbers']);
  assert.deepEqual(kinds('ssn', ['123-45-6789', '219-09-9999']), ['US social security numbers']);
});

test('order numbers, amounts, dates and codes are not personal data', () => {
  assert.deepEqual(kinds('order_id', Array.from({ length: 200 }, (_, i) => 40_000_000_000_000 + i * 7)), []);
  assert.deepEqual(kinds('order_id', Array.from({ length: 200 }, (_, i) => 10_000_000_000 + i * 13)), []);
  assert.deepEqual(kinds('sku', ['AB-12', 'CD-34', 'EF-56']), []);
  assert.deepEqual(kinds('day', ['2026-01-02', '2026-02-03']), []);
  assert.deepEqual(kinds('visits', [5551234, 5559876]), []);
  assert.deepEqual(kinds('product_name', ['Oak chair', 'Lamp']), []);
  assert.deepEqual(kinds('ref', ['4242424242424242']), [], 'one number may fit by chance');
});

test('contact details are named, and only grave columns are covered', () => {
  const rows = [['Ana', 'ana@shop.test', '+34 600 111 222', CARDS[0]!], ['Ben', 'ben@shop.test', '+44 7700 900123', CARDS[1]!], ['Cy', 'cy@shop.test', '', CARDS[3]!], ['Di', 'di@shop.test', '+1 202 555 0101', null]];
  const found = personalColumns(['first_name', 'mail', 'phone', 'card_number'], rows);
  assert.deepEqual(found.map((item) => [item.what, item.grave]), [['names of people', false], ['email addresses', false], ['phone numbers', false], ['payment card numbers', true]]);
  assert.deepEqual(coverPersonal(rows, found)[0], ['Ana', 'ana@shop.test', '+34 600 111 222', '•••• 4242']);
  assert.equal(coverPersonal(rows, found)[3]![3], null);
  assert.equal(rows[0]![3], CARDS[0], 'the rows it was given stay as they were');
});

test('a table of customers reaches the app without whole card numbers, and the builder is told to say so', async () => {
  const engine = new DataEngine();
  await engine.load({ name: 'customers.csv', kind: 'csv', bytes: new Uint8Array(Buffer.from(`email,card,total\n${CARDS.map((card, i) => `p${i}@shop.test,${card},${i * 10}`).join('\n')}\n`)) });
  engine.seal();
  const session = { tables: engine.tables, unread: [], rows: async (name: string, most: number) => engine.rows(name, most) } as unknown as DataSession;
  const [table] = await builderTables(session, () => false);
  assert.ok(!table!.code!.includes('4242 4242') && !table!.code!.includes('378282246310005'));
  assert.match(table!.code!, /•••• 4242/);
  assert.match(table!.note, /email \(email addresses\), card \(payment card numbers\)/);
  assert.match(table!.note, /only the last four characters/);
});

// Published examples, or numbers made here to fit each country's rule.
test('identity numbers of more countries are told by their own rules', () => {
  const four = (value: string) => [value, value, value, value];
  for (const [value, what] of [
    ['15 070649 C 103', 'German pension insurance numbers'], ['A123456780', 'German health insurance numbers'], ['86095742719', 'German tax numbers'],
    ['10000000146', 'Turkish identity numbers'], ['1101700230708', 'Thai identity numbers'], ['131052-308T', 'Finnish identity codes'], ['811218-9876', 'Swedish identity numbers'],
    ['943 476 5919', 'UK NHS numbers'], ['MORGA657054SM9IJ', 'UK driving licence numbers'], ['1EG4-TE5-MK73', 'US Medicare numbers'], ['11010519491231002X', 'Chinese identity numbers'],
    ['255081416802538', 'French social security numbers'], ['HEGG560427MVZRRL04', 'Mexican CURP numbers'],
  ] as const) assert.deepEqual(kinds('ref', four(value)), [what], value);
  for (const [name, value, what] of [
    ['SIN', '130 692 544', 'Canadian social insurance numbers'], ['tfn', '123 456 782', 'Australian tax file numbers'], ['bsn', '111222333', 'Dutch citizen numbers'],
    ['cnic', '35202-1234567-1', 'Pakistani identity numbers'], ['voter_id', 'ABC1234567', 'Indian voter numbers'], ['rrn', '201212-3123456', 'Korean resident numbers'], ['bank_account', '000123456789', 'bank account numbers'],
  ] as const) assert.deepEqual(kinds(name, [value]), [what], name);
});

test('ordinary codes, times and counts stay what they are', () => {
  const run = (make: (i: number) => string | number) => Array.from({ length: 300 }, (_, i) => make(i));
  for (const values of [run((i) => 1_734_912_000_000 + i * 61_000), run((i) => 1_734_912_000 + i * 61), run((i) => 7_911_123_400 + i), run((i) => `A${100_000_000 + i * 37}`), run((i) => 20_260_101_000_000 + i),
    run((i) => 4_000_000_000_000_000 + i * 13), run((i) => `INV-2026-${1000 + i}`), run((i) => `10.${i % 250}`)]) assert.deepEqual(kinds('ref', values), [], String(values[1]));
});

test('a private number inside one note among many is covered, and the rest of the note stays', () => {
  const rows = Array.from({ length: 3000 }, (_, i) => [i, `Order ${4_000_000_000_000_000 + i} left at the door, call 5550101`]) as Array<Array<string | number>>;
  rows[2_777]![1] = 'Paid with 4242 4242 4242 4242, send back to GB82 WEST 1234 5698 7654 32 PLEASE';
  rows[2_900]![1] = 'SSN 219-09-9999 and password: hunter2!x given by phone';
  const found = personalColumns(['id', 'notes'], rows), covered = coverPersonal(rows, found);
  assert.equal(found.length, 1);
  assert.match(found[0]!.what, /payment card numbers.*inside the text/);
  assert.equal(covered[2_777]![1], 'Paid with •••• 4242, send back to •••• 5432 PLEASE');
  assert.equal(covered[2_900]![1], 'SSN •••• 9999 and password: •••• given by phone');
  assert.equal(covered.filter((row, i) => row[1] !== rows[i]![1]).length, 2, 'an order number is left alone');
  assert.deepEqual(personalColumns(['notes'], [['Ask ana@shop.test about it'], ['ok']]).map((item) => [item.what, item.grave]), [['email addresses inside the text', false]]);
});

test('names and streets inside notes are told in several languages, and ordinary notes are not', () => {
  for (const [note, what] of [
    ['Hi, my name is Aisha and the box is broken', 'names of people inside the text'], ['Bitte an Frau Schneider weitergeben', 'names of people inside the text'], ['Spoke with Omar Haddad about the refund', 'names of people inside the text'],
    ['Leave it at 221B Baker Street please', 'street addresses inside the text'], ['Lieferung an Hauptstraße 12 im Hof', 'street addresses inside the text'], ['Livrer au 12 rue de Rivoli demain', 'street addresses inside the text'], ['Entregar en Calle Mayor 45 por la tarde', 'street addresses inside the text'],
    ['Dr. Khan lives at 10 Park Road', 'names of people, street addresses inside the text'],
  ] as const) assert.deepEqual(personalColumns(['notes'], [[note], ['all fine here']]).map((item) => [item.what, item.grave]), [[what, false]], note);
  for (const note of ['Dear Customer Service, the lid is loose', 'Sold 40 Blue Lamps and 12 Red Chairs', 'Contact support when it is late', 'The drive was full after 20 GB', 'Kind regards from the team', 'Version 12 Street Edition is out']) assert.deepEqual(personalColumns(['notes'], [[note]]), [], note);
});
