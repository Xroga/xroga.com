import assert from 'node:assert/strict';
import { test } from 'node:test';
import { givenWithBuild } from './given';
import { newBuildSession, runBuild, type BuilderDeps } from './loop';
import { removedNames } from './removedNames';
import { createRunner } from './runner';
import { pagesToDraw } from '../documents';
import { lookInProject, lookupNotes, wholeProject, type UploadedProject } from '../uploadedProject';

const clean = { failures: [], checked: [], unchecked: [] };
const project = (files: Record<string, string>, rest: Record<string, string>): UploadedProject => ({ id: 'zip', name: 'shop.zip', root: '', archive: new Blob([]), files, rest, outline: '', left: 0 });

test('names a change took away are told from names that only moved inside the file', () => {
  const gone = (path: string, before: string, now: string) => removedNames({ [path]: now }, { [path]: before }).map((item) => item.name);
  assert.deepEqual(gone('a.ts', 'export function total() {}\nexport const tax = 1;\nexport type Money = 1;', 'const tax = 1;\nexport { tax };\nexport type Money = 2;'), ['total']);
  assert.deepEqual(gone('a.ts', 'export { a as b, c };', 'export { c };'), ['b']);
  assert.deepEqual(gone('a.ts', 'export const total = 1;', "export * from './b';"), []);
  assert.deepEqual(gone('a.py', 'def vat():\n  pass\nRATE = 2', 'RATE = 3'), ['vat']);
  assert.deepEqual(removedNames({ 'a.css': '' }, { 'a.css': 'export const x = 1' }), []);
});

test('a rename in an attached project reaches the files the model was not shown', async () => {
  const seen: unknown[] = [];
  const deps: BuilderDeps = { plan: async () => ['a'], repair: async () => ({}), check: async () => ({ ...clean }), save: async () => {},
    write: async () => ({ files: { 'a.ts': 'sum' }, everywhere: { renames: [['total', 'sum']], rewrites: [] } }),
    across: async (_change, repo, shown, held, _signal, upload) => { seen.push([repo, shown, upload, held]); return { before: { 'far.ts': 'total' }, after: { 'far.ts': 'sum' }, problems: [], notes: [] }; } };
  const done = await runBuild({ ...newBuildSession('i', 'rename', { 'a.ts': 'total' }), upload: { id: 'zip', name: 'shop.zip', outline: '- far.ts' } }, deps);
  assert.deepEqual(seen, [[undefined, ['a.ts'], 'zip', { 'a.ts': 'total' }]], 'the old name is still defined in what is sent');
  assert.equal(done.files['far.ts'], 'sum');
  assert.match(done.check!.unchecked.join(), /1 more file of the project: far\.ts/);
});

test('a whole project is sent with the files that matter first, and what does not fit is named', () => {
  const rest = Object.fromEntries(Array.from({ length: 700 }, (_, i) => [`p${i}.ts`, i === 699 ? 'total' : 'x']));
  const sent = wholeProject(project({ 'a.ts': 'total' }, rest), { 'a.ts': 'sum' }, ['total']);
  assert.equal(Object.keys(sent.files)[0], 'p699.ts');
  assert.equal(sent.files['a.ts'] ?? 'sum', 'sum');
  assert.ok(Object.keys(sent.files).length <= 590);
  assert.deepEqual(sent.left, []);
  assert.deepEqual(wholeProject(project({ 'a.ts': 'total', 'dist/a.js': 'total', 'xroga-table-x.js': 'total' }, {}), {}, ['total']), { files: { 'a.ts': 'total' }, left: [] });
  const large = 'total ' + 'y'.repeat(390_000);
  const cut = wholeProject(project({}, Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`big${i}.ts`, large]))), {}, ['total']);
  assert.equal(Object.keys(cut.files).length + cut.left.length, 30);
  assert.ok(cut.left.length > 0);
});

test('a search in an attached project names where a thing is defined and every file it did not show', () => {
  const files = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`src/u${i}.ts`, 'pay()']));
  const all = { ...files, 'src/pay.ts': '\nexport function pay() {}' };
  const found = lookInProject(all, ['nope/pay.ts'], ['pay']);
  const notes = lookupNotes(all, found, ['nope/pay.ts'], ['pay', 'ghost']);
  assert.ok(found['src/pay.ts']);
  assert.match(notes, /nope\/pay\.ts is not in the project.*there is src\/pay\.ts/);
  assert.match(notes, /defined at src\/pay\.ts:2 export function pay/);
  assert.match(notes, /also in src\/u4\.ts.*src\/u8\.ts/);
  assert.match(notes, /nothing contains “ghost”/);
});

test('a name taken away while other files use it goes back to be repaired, and an unread project is not called checked', async () => {
  const kept = new Map<string, string>();
  let repaired: readonly string[] = [], broken = true;
  const run = async (uses: () => Promise<Array<{ path: string; name: string; files: string[] }>>) => {
    const runner = createRunner(() => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }), async () => ({
      plan: async () => ['a'], write: async () => ({ 'a.ts': 'export const other = 1;' }), check: async () => ({ ...clean }), syntax: async () => ({ ...clean }), uses,
      repair: async (_r, _f, failures) => { repaired = failures; broken = false; return { 'a.ts': 'export const total = 1;' }; },
    }));
    runner.setOwner('ann');
    const id = crypto.randomUUID();
    await runner.start(id, 'drop it', undefined, undefined, undefined, project({ 'a.ts': 'export const total = 1;' }, {}));
    return runner.view(id).session!;
  };
  const done = await run(async () => (broken ? [{ path: 'a.ts', name: 'total', files: ['far.ts'] }] : []));
  assert.match(repaired[0]!, /“total” was taken out of a\.ts, but far\.ts still uses it/);
  assert.equal(done.status, 'done');
  const unread = await run(async () => { throw new Error('the ZIP is closed'); });
  assert.match(unread.check!.unchecked.join(), /still use total.*the ZIP is closed/);
});

test('attachments that do not fit in a build are named', () => {
  const page = (n: number, size: number) => ({ url: 'data:image/jpeg;base64,' + 'A'.repeat(size), name: `p${n}.jpg` });
  const given = givenWithBuild([], Array.from({ length: 30 }, (_, n) => page(n, 10)))!;
  assert.equal(given.attachments!.length, 24);
  assert.match(given.material!, /p24\.jpg.*p29\.jpg/);
  const heavy = givenWithBuild([], [page(1, 5_000_000), page(2, 5_000_000), page(3, 10)])!;
  assert.deepEqual(heavy.attachments!.map((file) => file.name), ['p1.jpg', 'p3.jpg']);
  assert.deepEqual(pagesToDraw([2, 5, 9], 2), { drawn: [2, 5], left: [9] });
});
