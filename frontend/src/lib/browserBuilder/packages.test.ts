import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookUpPackages, packagesOf, type PackageReport } from './packages';

const manifest = (dependencies: Record<string, string>, more = {}) => JSON.stringify({ name: 'app', dependencies, ...more });

test('only packages this build brings in or changes are looked up', () => {
  const base = { 'package.json': manifest({ react: '^18.2.0', lodash: '4.17.15' }) };
  assert.deepEqual(packagesOf(base, base), []);
  assert.deepEqual(packagesOf({ 'package.json': manifest({ react: '^18.2.0', lodash: '4.17.21', three: '^0.170.0' }, { devDependencies: { vite: '^5' } }) }, base).map((item) => [item.name, item.wants, item.dev]), [['lodash', '4.17.21', undefined], ['three', '^0.170.0', undefined], ['vite', '^5', true]]);
});

test('folders, repositories and the project’s own packages are left out; Python lists are read', () => {
  const files = { 'package.json': manifest({ a: 'workspace:*', b: 'file:../b', c: 'github:x/y', ui: '1.0.0', d: 'latest' }), 'packages/ui/package.json': JSON.stringify({ name: 'ui' }), 'requirements.txt': '# tools\nflask==2.2.0\nrequests[socks]>=2.0 ; python_version > "3"\n-r other.txt\nnumpy\n', 'broken/package.json': '{' };
  assert.deepEqual(packagesOf(files).map((item) => `${item.kind} ${item.name} ${item.wants}`), ['npm d latest', 'pypi flask 2.2.0', 'pypi requests >=2.0', 'pypi numpy ']);
});

test('problems go to the repair, and what was not looked up is said', async () => {
  const report: PackageReport = { problems: ['There is no package named “x”'], notes: ['y is old'], checked: 2, unchecked: ['z'] };
  const files = { 'package.json': manifest({ x: '1', y: '1', z: '1' }) };
  assert.deepEqual(await lookUpPackages(files, undefined, async () => report)(), { failures: report.problems, checked: ['Looked up 2 packages for known security problems'], unchecked: ['y is old', 'Known security problems could not be looked up for: z'] });
  assert.deepEqual((await lookUpPackages(files, undefined, async () => { throw new Error('offline'); })()).unchecked, ['Known security problems could not be looked up for: x, y, z']);
});

test('a slow answer never holds a build up, and a build with no package asks nothing', async () => {
  const started = Date.now();
  const late = await lookUpPackages({ 'package.json': manifest({ x: '1' }) }, undefined, () => new Promise(() => {}), undefined, 40)();
  assert.ok(Date.now() - started < 1_000);
  assert.equal(late.failures.length, 0);
  assert.match(late.unchecked[0]!, /could not be looked up for: x/);
  assert.deepEqual(await lookUpPackages({ 'index.html': '<p>Hi</p>' }, undefined, async () => { throw new Error('asked'); })(), { failures: [], checked: [], unchecked: [] });
});
