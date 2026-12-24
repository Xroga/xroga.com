import assert from 'node:assert/strict';
import test from 'node:test';
import { acrossRepository, type Everywhere } from './acrossRepository.js';
import { lookupGaps, readBuilderStep, readFinished, repositoryForBuilder } from './browserBuilderStep.js';

const change = (renames: Array<[string, string]>, rewrites: Everywhere['rewrites'] = []): Everywhere => ({ renames, rewrites });
const repo = [
  { path: 'src/money.ts', content: 'export function total(a: number) { return a; }' },
  { path: 'src/cart.ts', content: 'import { total } from "./money.js";\n// total is shown\nexport const sum = `Sum ${total(2)} total`;\nconst label = "total";' },
  { path: 'src/far.ts', content: 'export { total } from "./money";' },
  { path: 'src/other.ts', content: 'const total = 3;\nexport default total;' },
  { path: 'src/clash.ts', content: 'import { total } from "./money";\nconst amount = total(1);' },
  { path: '.env', content: 'total=1' },
];

test('a rename follows the imports into files the model never saw, and leaves other things of the same name', () => {
  const done = acrossRepository(repo, change([['total', 'amount']]), new Set(['src/money.ts']));
  assert.deepEqual(Object.keys(done.after).sort(), ['src/cart.ts', 'src/far.ts']);
  assert.equal(done.after['src/cart.ts'], 'import { amount } from "./money.js";\n// total is shown\nexport const sum = `Sum ${amount(2)} total`;\nconst label = "total";');
  assert.equal(done.before['src/cart.ts'], repo[1]!.content);
  assert.match(done.problems.join(), /src\/clash\.ts .*already has something named “amount”/);
  assert.ok(!JSON.stringify(done).includes('.env'));
});

test('where imports cannot be followed, only a name defined once is changed', () => {
  const go = [{ path: 'a.go', content: 'func Total() int { return 1 }' }, { path: 'b.go', content: 'var x = Total()' }];
  assert.deepEqual(acrossRepository(go, change([['Total', 'Sum']]), new Set(['a.go'])).after, { 'b.go': 'var x = Sum()' });
  const twice = [...go, { path: 'c.go', content: 'func Total() int { return 2 }' }];
  const done = acrossRepository(twice, change([['Total', 'Sum']]), new Set(['a.go']));
  assert.deepEqual(done.after, {});
  assert.match(done.notes[0]!, /b\.go, c\.go/);
});

test('a later rule works on what an earlier one left, whether or not that was saved, and never twice', () => {
  const files = [{ path: 'a.ts', content: 'run(1);' }];
  const rule = change([], [{ search: 'run($A)', replace: 'await run($A)', found: 0 }]), next = change([['run', 'start']]);
  const first = acrossRepository(files, rule, new Set()).after;
  assert.deepEqual(first, { 'a.ts': 'await run(1);' });
  const own = [{ path: 'b.ts', content: 'export function run() {}' }];
  for (const branch of [files, [{ path: 'a.ts', content: first['a.ts']! }]]) {
    const js = [...own, { path: 'a.ts', content: 'import { run } from "./b";\n' + branch[0]!.content }];
    const done = acrossRepository(js, next, new Set(['b.ts']), { 'a.ts': 'import { run } from "./b";\nawait run(1);' });
    assert.deepEqual(done.after, { 'a.ts': 'import { start } from "./b";\nawait start(1);' });
    assert.deepEqual(done.before, { 'a.ts': 'import { run } from "./b";\nawait run(1);' });
  }
  assert.match(acrossRepository(files, change([], [{ search: 'none($A)', replace: 'x($A)', found: 0 }]), new Set()).problems[0]!, /fits nowhere/);
  assert.deepEqual(acrossRepository(files, change([], [{ search: 'none($A)', replace: 'x($A)', found: 2 }]), new Set()).problems, []);
});

const fence = '```';
test('a rewrite block changes what was shown, and is handed on for the rest of a repository', () => {
  const text = `I moved the calls.\n\n${fence}rewrite\n<<<<<<< SEARCH\ngo($A)\n=======\nrun($A)\n>>>>>>> REPLACE\n${fence}`;
  assert.deepEqual(readBuilderStep('write', text, { 'a.ts': 'go(1);' }), { files: { 'a.ts': 'run(1);' }, report: 'I moved the calls.' });
  assert.deepEqual(readFinished('write', text, 'stop', { 'a.ts': 'x' }, '', true), { files: {}, report: 'I moved the calls.', everywhere: { renames: [], rewrites: [{ search: 'go($A)', replace: 'run($A)', found: 0 }] } });
  const nowhere = readBuilderStep('write', text, { 'a.ts': 'x' }) as { unapplied: string[] };
  assert.match(nowhere.unapplied[0]!, /fits nowhere/);
});

test('lookups past the room of one round are named, never dropped', () => {
  const asked = Array.from({ length: 12 }, (_, i) => `web: question ${i}`).join('\n');
  const { need } = readBuilderStep('write', `${fence}need\n${asked}\n${fence}`) as { need: { web: string[]; over: string[] } };
  assert.equal(need.web.length, 9);
  assert.deepEqual(need.over, ['web: question 9', 'web: question 10', 'web: question 11']);
});

test('what a lookup could not give is said, with where the file really is', () => {
  const said = lookupGaps(repo, ['big.ts'], {}, ['.env', 'big.ts', 'lib/cart.ts', 'src/far.ts'], ['absent']);
  for (const part of [/\.env may hold secret keys/, /big\.ts is too large/, /lib\/cart\.ts is not in the repository; there is src\/cart\.ts/, /src\/far\.ts did not fit/, /nothing contains “absent”/, /1 more were not read/]) assert.match(said, part);
  assert.equal(lookupGaps(repo, [], { 'src/far.ts': '' }, ['src/far.ts'], []), '');
  assert.match(lookupGaps(repo, [], { 'src/money.ts': '' }, [], ['total']), /“total” is also in src\/cart\.ts, .*not shown/, 'a match that was not given is named');
});

test('files that were not read are listed by name, and a list that is cut says so', () => {
  const given = repositoryForBuilder([{ path: 'a.ts', content: 'x' }], undefined, ['src/late.ts', '.env', 'dist/x.js']);
  assert.equal(given.outline, '- src/late.ts');
  assert.equal(given.left, 1);
  const many = repositoryForBuilder([], undefined, Array.from({ length: 5_000 }, (_, i) => `src/part-${i}.ts`));
  assert.match(many.outline, /\(and \d+ more files not listed; search to find them\)$/);
});

test('a name defined in several places is only renamed when it is known which one is meant', () => {
  const files = [...repo.slice(0, 2), { path: 'src/own.ts', content: 'export function total() {}' }, { path: 'src/both.ts', content: 'import { total } from "./own";\nimport "./money";\ntotal();' }];
  const blind = acrossRepository(files, change([['total', 'amount']]), new Set());
  assert.deepEqual(blind.after, {}, 'the uses are never renamed without the thing itself');
  assert.match(blind.problems[0]!, /defined in src\/money\.ts, src\/own\.ts/);
  const known = acrossRepository(files, change([['total', 'amount']]), new Set(['src/money.ts']));
  assert.deepEqual(Object.keys(known.after), ['src/cart.ts'], 'a file that also uses the other one is left');
  assert.match(known.notes[0]!, /src\/own\.ts, src\/both\.ts/);
  const alone = acrossRepository(repo.slice(0, 2), change([['total', 'amount']]), new Set());
  assert.deepEqual(Object.keys(alone.after).sort(), ['src/cart.ts', 'src/money.ts'], 'an unseen definition changes with its uses');
});
