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
