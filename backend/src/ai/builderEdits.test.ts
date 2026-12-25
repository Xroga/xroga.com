import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEdit, LEFT_OUT, readEdits } from './builderEdits.js';

const file = 'function a() {\n  return 1;\n}\n\nfunction b() {\n  return 1;\n}\n';

test('edit blocks are read, and a whole file is not mistaken for one', () => {
  assert.deepEqual(readEdits('<<<<<<< SEARCH\nx\n=======\ny\n>>>>>>> REPLACE'), [{ search: 'x', replace: 'y' }]);
  assert.equal(readEdits(file), undefined);
});

test('only the named lines change', () => {
  assert.deepEqual(applyEdit(file, { search: 'function b() {\n  return 1;', replace: 'function b() {\n  return 2;' }), { content: file.replace('function b() {\n  return 1;', 'function b() {\n  return 2;') });
});

test('a lost indent is restored', () => {
  assert.deepEqual(applyEdit('a {\n    x: 1;\n    y: 2;\n}', { search: 'x: 1;\ny: 2;', replace: 'x: 3;\ny: 4;' }), { content: 'a {\n    x: 3;\n    y: 4;\n}' });
});

test('a place that is missing or repeated is never guessed', () => {
  assert.match((applyEdit(file, { search: '  return 1;', replace: '  return 9;' }) as { problem: string }).problem, /2 times/);
  assert.match((applyEdit(file, { search: 'function a() {\n  return 7;', replace: '' }) as { problem: string }).problem, /not in the file[\s\S]*function a/);
});

test('placeholders for left-out code are recognised and ordinary comments are not', () => {
  for (const line of ['// ... rest of the code', '  # existing code unchanged', '<!-- previous content here -->', '// ...']) assert.match(line, LEFT_OUT);
  for (const line of ['// Add the remaining time to the total', '# Read the existing file', 'const rest = [...items];']) assert.doesNotMatch(line, LEFT_OUT);
});

test('a builder reply edits the files it was given and reports what it could not', async () => {
  const { readBuilderStep } = await import('./browserBuilderStep.js');
  const block = (path: string, body: string) => '```js path=' + path + '\n' + body + '\n```\n';
  const edit = (search: string, replace: string) => `<<<<<<< SEARCH\n${search}\n=======\n${replace}\n>>>>>>> REPLACE`;
  const reply = readBuilderStep('repair', block('a.js', edit('let x = 1;', 'let x = 2;')) + block('a.js', edit('let y = 1;', 'let y = 2;')) + block('a.js', edit('let z;', '')), { 'a.js': 'let x = 1;\nlet y = 1;' });
  assert.deepEqual((reply as { files: Record<string, string> }).files, { 'a.js': 'let x = 2;\nlet y = 2;' });
  assert.equal((reply as { unapplied: string[] }).unapplied.length, 1);
});

test('a file named in a heading above its block is read too', async () => {
  const { readBuilderStep } = await import('./browserBuilderStep.js');
  const text = '### a.js\n```js\n<<<<<<< SEARCH\nold\n=======\nnew\n>>>>>>> REPLACE\n```\n\n```css path=b.css\np{}\n```';
  assert.deepEqual(readBuilderStep('write', text, { 'a.js': 'old' }), { files: { 'a.js': 'new', 'b.css': 'p{}' } });
});

test('files that did not fit are mapped, and are never overwritten unseen', async () => {
  const { readBuilderStep, repositoryForBuilder } = await import('./browserBuilderStep.js');
  const read = repositoryForBuilder([{ path: 'a.ts', content: 'x' }, { path: 'big/util.ts', content: 'export function money(n: number) {\n' + 'y'.repeat(100) }], 20);
  assert.equal(read.outline, '- big/util.ts\n  export function money(n: number)  [1]');
  const reply = readBuilderStep('write', '```ts path=big/util.ts\nexport const money = 1;\n```', read.files, read.outline) as { files: object; unapplied: string[] };
  assert.deepEqual(reply.files, {});
  assert.match(reply.unapplied[0]!, /was not shown/);
});

test('Windows line endings are kept, and a stray blank line above the search is forgiven', () => {
  assert.deepEqual(applyEdit('a\r\nb\r\nc\r\n', { search: 'b', replace: 'x\ny' }), { content: 'a\r\nx\r\ny\r\nc\r\n' });
  assert.deepEqual(applyEdit('one\ntwo\nthree', { search: '\ntwo\nthree', replace: '\n2\n3' }), { content: 'one\n2\n3' });
});

test('a large repository still names every file it could not show, so none is written over blind', async () => {
  const { readBuilderStep, repositoryForBuilder } = await import('./browserBuilderStep.js');
  const body = Array.from({ length: 8 }, (_, i) => `export function aLongFunctionNameNumber${i}(first: string, second: number) {}`).join('\n');
  const snapshot = Array.from({ length: 400 }, (_, i) => ({ path: `src/module${i}.ts`, content: body }));
  const given = repositoryForBuilder(snapshot, 0);
  assert.equal(given.left, 400);
  assert.match(given.outline, /- src\/module399\.ts/);
  const read = readBuilderStep('write', '```ts path=src/module399.ts\nexport {};\n```', {}, given.outline);
  assert.ok(!(read && 'files' in read && read.files['src/module399.ts']));
});

