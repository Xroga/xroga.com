import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { pullMerge, switchMerge } from './gitSync';
import { newBuildSession, runBuild, type Across, type BuilderDeps, type BuildSession } from './loop';
import { modelSteps } from './modelSteps';
import { changeOf } from './projects';
import { removedNames } from './removedNames';
import { buildSummary } from './summary';
import { changedArchive, lookInProject, lookupNotes, openZip } from '../uploadedProject';

const base = { 'src/a.ts': "import { b } from './b';", 'src/b.ts': 'export const b = 1;', 'src/old.ts': 'export const old = 1;' };
const ok = { failures: [], checked: ['ok'], unchecked: [] };
const deps = (more: Partial<BuilderDeps>): BuilderDeps => ({ plan: async () => ['x'], write: async () => ({ files: {} }), repair: async () => ({ files: {} }), check: async () => ok, save: async () => {}, ...more });

test('a file the model takes away leaves the build, and is remembered until it is saved', async () => {
  const done = await runBuild(newBuildSession('1', 'tidy', base), deps({ write: async () => ({ files: { 'src/lib/b.ts': 'export const b = 1;' }, removed: ['src/b.ts', 'src/old.ts'] }) }));
  assert.equal(done.status, 'done');
  assert.deepEqual(Object.keys(done.files).sort(), ['src/a.ts', 'src/lib/b.ts']);
  assert.deepEqual(done.removed, ['src/b.ts', 'src/old.ts']);
  assert.match(buildSummary(done), /Removed: `src\/b\.ts`, `src\/old\.ts`/);
});

test('taking files away is work enough on its own, and a locked file stays', async () => {
  const start: BuildSession = { ...newBuildSession('1', 'tidy', base), locked: ['src/b.ts'] };
  const done = await runBuild(start, deps({ write: async () => ({ files: {}, removed: ['src/b.ts', 'src/old.ts'] }) }));
  assert.equal(done.status, 'done');
  assert.deepEqual(Object.keys(done.files).sort(), ['src/a.ts', 'src/b.ts']);
  assert.deepEqual(done.removed, ['src/old.ts']);
  assert.match(buildSummary(done), /Removed 1 file/);
});

test('a repair may put it back, and neither a lookup nor a change everywhere does', async () => {
  let checks = 0, repairs = 0;
  const across: Across = { before: { 'src/old.ts': 'old', 'src/far.ts': 'x' }, after: { 'src/old.ts': 'new', 'src/far.ts': 'y' }, problems: [], notes: [] };
  const done = await runBuild({ ...newBuildSession('1', 'tidy', base), repo: { name: 'o/r', branch: 'main' } }, deps({
    write: async () => ({ files: {}, removed: ['src/b.ts', 'src/old.ts'], everywhere: { renames: [['x', 'y']], rewrites: [] } }),
    across: async () => structuredClone(across),
    look: async () => ({ files: { 'src/old.ts': 'export const old = 1;', 'src/new.ts': 'n' }, notes: '' }),
    check: async () => (checks++ ? ok : { ...ok, failures: ['a uses b'] }),
    repair: async () => (repairs++ ? { files: { 'src/b.ts': 'export const b = 2;' } } : { need: { read: ['src/old.ts', 'src/new.ts'], search: [], web: [] } }),
  }));
  assert.equal(done.files['src/b.ts'], 'export const b = 2;');
  assert.equal(done.files['src/old.ts'], undefined);
  assert.equal(done.files['src/far.ts'], 'y');
  assert.deepEqual(done.removed, ['src/old.ts']);
});

test('the reply of the server carries it to the loop', async () => {
  const steps = modelSteps(async () => ({ files: {}, removed: ['a.ts'] }));
  assert.deepEqual(await steps.write('x', [], 'none'), { files: {}, removed: ['a.ts'], unapplied: [] });
});

test('getting the latest does not bring it back, a later request still knows, and another person’s newer copy is named', () => {
  const mine = { 'src/a.ts': base['src/a.ts'] };
  assert.deepEqual(pullMerge(base, mine, base, ['src/b.ts', 'src/old.ts']).files, mine);
  const from = { ...newBuildSession('1', 'tidy', base), files: mine, removed: ['src/b.ts', 'src/old.ts'], repo: { name: 'o/r', branch: 'main' } };
  const next = changeOf(from, '1', 'and more');
  assert.deepEqual(next.removed, ['src/b.ts', 'src/old.ts']);
  assert.deepEqual(pullMerge(next.base!, next.base!, base, next.removed).files, mine);
  assert.deepEqual(pullMerge(base, mine, { ...base, 'src/old.ts': 'newer' }, ['src/old.ts']).conflicts, ['src/old.ts']);
  assert.deepEqual(Object.keys(switchMerge(base, mine, base, ['src/old.ts']).files).sort(), ['src/a.ts', 'src/b.ts']);
});

test('a deleted file is checked for whoever still imports it', () => {
  assert.deepEqual(removedNames({ 'src/a.ts': '' }, base, ['src/old.ts', 'src/never.ts']).filter((item) => item.name === '*'), [{ path: 'src/old.ts', name: '*' }]);
});

const zipped = async () => {
  const zip = new JSZip();
  zip.file('shop/package.json', '{}');
  zip.file('shop/src/old.ts', 'export const old = 1;');
  zip.file('shop/src/big.ts', 'export function first() {\n  return 1;\n}\n' + 'const a = 1;\n'.repeat(12_000) + 'export function pay() {\n  return "needle";\n}\n');
  const opened = await openZip(new File([await zip.generateAsync({ type: 'blob' })], 'shop.zip'));
  assert.ok('project' in opened);
  return opened.project;
};

test('the ZIP is handed back without the files taken away', async () => {
  const project = await zipped();
  const back = await JSZip.loadAsync(await changedArchive(project, {}, ['src/old.ts']));
  assert.deepEqual(Object.keys(back.files).filter((name) => !name.endsWith('/')).sort(), ['shop/package.json', 'shop/src/big.ts']);
});

test('a long file of an attached project is read by its parts', async () => {
  const project = await zipped(), all = { ...project.files, ...project.rest };
  const found = lookInProject(all, ['src/big.ts'], ['needle']);
  assert.deepEqual(found, {});
  const notes = lookupNotes(all, found, ['src/big.ts', 'src/big.ts#first'], ['needle']);
  assert.match(notes, /src\/big\.ts#first \(lines 1-3 of/);
  assert.match(notes, /src\/big\.ts#pay \(lines[\s\S]*needle/);
  assert.match(notes, /too large to show whole/);
});
