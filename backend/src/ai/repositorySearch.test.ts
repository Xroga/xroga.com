import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookInRepositoryWithNotes, repositoryForBuilder } from './browserBuilderStep.js';

const files = [
  { path: 'src/cart.test.ts', content: 'checkout total checkout total checkout total' },
  { path: 'src/cart.ts', content: 'export function checkoutTotal() { return 1; }\n' },
  { path: 'src/pay.ts', content: "const key = 'sk-live1abcdefghijklmnop';\nexport const payNow = key;" },
  { path: 'src/call.ts', content: "export const call = (t) => fetch('/x', { headers: { Authorization: 'Bearer ' + t } });" },
];

test('code comes before its tests, and a misspelt search still finds it', () => {
  assert.equal(Object.keys(lookInRepositoryWithNotes(files, [], ['checkout total']).files)[0], 'src/cart.ts');
  assert.ok(lookInRepositoryWithNotes(files, [], ['how chekout works']).files['src/cart.ts']);
});

test('what is missing is said, with the closest name', () => {
  const { notes } = lookInRepositoryWithNotes(files, ['src/carts.ts'], ['zzqqxx']);
  assert.match(notes, /no file src\/carts\.ts; the closest names are src\/cart\.ts/);
  assert.match(notes, /Nothing in the repository matches “zzqqxx”/);
});

test('a file whose text holds a key is named and never given; one that only builds a header is given', () => {
  const looked = lookInRepositoryWithNotes(files, ['src/pay.ts', 'src/call.ts'], []);
  assert.deepEqual(Object.keys(looked.files), ['src/call.ts']);
  assert.match(looked.notes, /src\/pay\.ts was left out because its text holds a secret key/);
  assert.doesNotMatch(looked.notes, /sk-live1/);
  const given = repositoryForBuilder(files);
  assert.equal(given.files['src/pay.ts'], undefined);
  assert.match(given.outline, /- src\/pay\.ts/);
  assert.doesNotMatch(given.outline, /payNow|sk-live1/);
});

test('a file too long for the room is shown around what was searched', () => {
  const long = { path: 'src/long.ts', content: `${'let a = 1;\n'.repeat(400)}export function taxFor() {}\n${'let b = 2;\n'.repeat(400)}` };
  const looked = lookInRepositoryWithNotes([long], [], ['taxFor'], 1_000);
  assert.deepEqual(looked.files, {});
  assert.match(looked.notes, /too long to show whole[\s\S]*lines 393 to 425:[\s\S]*taxFor/);
});
