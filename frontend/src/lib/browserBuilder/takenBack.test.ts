import assert from 'node:assert/strict';
import test from 'node:test';
import { newBuildSession, runBuild, type BuilderDeps, type CheckResult } from './loop';

const says = (...failures: string[]): CheckResult => ({ failures, checked: [], unchecked: [] });
const deps = (more: Partial<BuilderDeps>): BuilderDeps => ({ plan: async () => ['x'], write: async () => ({ 'a.js': 'v0' }), repair: async () => ({}), check: async () => says(), save: async () => {}, ...more });

test('a repair that only adds problems is taken back, and the next one starts from the better files', async () => {
  const given: Array<{ files: Record<string, string>; failures: readonly string[]; effort: string }> = [];
  const results: Record<string, CheckResult> = { v0: says('line 4: total is wrong'), v1: says('line 9: total is wrong', 'the page is blank'), v2: says() };
  const done = await runBuild(newBuildSession('1', 'x'), deps({
    check: async (files) => results[files['a.js']!]!,
    repair: async (_request, files, failures, effort) => { given.push({ files, failures, effort }); return given.length === 1 ? { 'a.js': 'v1', 'b.js': 'new' } : { 'a.js': 'v2' }; },
  }));
  assert.equal(done.status, 'done');
  assert.deepEqual(done.files, { 'a.js': 'v2' });
  assert.deepEqual(given[1]!.files, { 'a.js': 'v0' });
  assert.match(given[1]!.failures.join('\n'), /line 4: total is wrong[\s\S]*was taken back[\s\S]*It caused: the page is blank/);
  assert.equal(given[1]!.effort, 'none', 'more thinking only after two failures');
  assert.equal(done.best, undefined);
});

test('one problem hidden behind another is progress, not harm', async () => {
  const results: Record<string, CheckResult> = { v0: says('does not compile'), v1: says('no title', 'no button'), v2: says() };
  let version = 0;
  const seen: string[] = [];
  const done = await runBuild(newBuildSession('1', 'x'), deps({ check: async (files) => results[files['a.js']!]!, repair: async (_r, files) => { seen.push(files['a.js']!); return { 'a.js': 'v' + ++version }; } }));
  assert.equal(done.status, 'done');
  assert.deepEqual(seen, ['v0', 'v1']);
});

test('the same harmful repair twice ends with the better files', async () => {
  const results: Record<string, CheckResult> = { v0: says('total is wrong'), v1: says('total is wrong', 'the page is blank') };
  const done = await runBuild(newBuildSession('1', 'x'), deps({ check: async (files) => results[files['a.js']!]!, repair: async () => ({ 'a.js': 'v1' }) }));
  // The best version is handed over, with what is still wrong said plainly; the work is not put on the reader.
  assert.equal(done.status, 'done');
  assert.deepEqual(done.files, { 'a.js': 'v0' });
  assert.match(done.check!.unchecked.join(' '), /total is wrong/);
});

test('a fault the project came with is tried once and then told, and does not hold the change back', async () => {
  const start = { ...newBuildSession('1', 'x', { 'a.js': 'old' }), repo: { name: 'o/r', branch: 'main' } };
  let repairs = 0;
  const done = await runBuild(start, deps({ check: async (files) => says(`missing image (${files['a.js']!.length})`), repair: async () => ({ 'a.js': 'fixed ' + ++repairs }) }));
  assert.equal(done.status, 'done');
  assert.equal(repairs, 1);
  assert.match(done.check!.unchecked[0]!, /^This was already so before the change: missing image/);
  // A new project has nothing before it: the fault is its own.
  const fresh = await runBuild(newBuildSession('2', 'x', { 'a.js': 'old' }), deps({ check: async () => says('missing image'), repair: async () => ({}) }));
  assert.match(fresh.check!.unchecked.join(' '), /missing image/);
  assert.doesNotMatch(fresh.check!.unchecked.join(' '), /already so before/);
});

test('a file looked up for the repair stays in view when the repair is taken back', async () => {
  const start = { ...newBuildSession('1', 'x', { 'a.js': 'old' }), repo: { name: 'o/r', branch: 'main', outline: 'lib.js' } };
  const results: Record<string, CheckResult> = { v0: says('total is wrong'), v1: says('total is wrong', 'the page is blank'), v2: says() };
  const seen: string[][] = [];
  const done = await runBuild(start, deps({
    check: async (files) => results[files['a.js']!] ?? says(),
    look: async () => ({ files: { 'lib.js': 'lib' }, notes: '' }),
    repair: async (_r, files) => { seen.push(Object.keys(files).sort()); return seen.length === 1 ? { need: { read: ['lib.js'], search: [], web: [] } } : { 'a.js': 'v' + (seen.length - 1) }; },
  }));
  assert.equal(done.status, 'done');
  assert.deepEqual(seen, [['a.js'], ['a.js', 'lib.js'], ['a.js', 'lib.js']]);
  assert.deepEqual(Object.keys(done.files).sort(), ['a.js', 'lib.js']);
});
