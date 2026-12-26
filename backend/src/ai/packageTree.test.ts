import assert from 'node:assert/strict';
import test from 'node:test';
import { forgetPackages, packageReport } from './packageAdvisories.js';
import { packagesOf } from './packagesAdded.js';
import { packageTree } from './packageTree.js';
import { resolveVersion } from './packageVersions.js';

const wanted = (files: Record<string, string>) => packagesOf(files).map((item) => `${item.kind} ${item.name} ${item.wants}${item.dev ? ' dev' : ''}`.trim());
const answers = (pages: Record<string, unknown>) => { const asked: string[] = []; const get = (async (url: string) => { asked.push(url); const page = pages[url]; return page === undefined ? new Response('no', { status: 404 }) : new Response(typeof page === 'string' ? page : JSON.stringify(page)); }) as unknown as typeof fetch; return { get, asked }; };

test('Swift, Julia, R and C++ lists are read, without branches, private servers and what the language brings itself', () => {
  assert.deepEqual(wanted({ 'Package.swift': 'x(dependencies: [\n .package(url: "https://github.com/a/b.git", from: "0.5.0"),\n .package(url: "https://github.com/a/c", exact: "1.2.3"),\n .package(url: "https://github.com/a/d", .upToNextMinor(from: "2.1.0")),\n .package(url: "https://github.com/a/e", "1.0.0"..<"3.0.0"),\n .package(url: "https://github.com/a/f", branch: "main"),\n // .package(url: "https://github.com/a/g", from: "1.0.0"),\n .package(path: "../h"),\n])' }), ['swift github.com/a/b >=0.5.0 <1.0.0', 'swift github.com/a/c 1.2.3', 'swift github.com/a/d ~2.1.0', 'swift github.com/a/e >=1.0.0 <3.0.0']);
  assert.deepEqual(wanted({ 'Package.resolved': '{"pins":[{"location":"https://github.com/a/b.git","state":{"version":"1.0.1"}},{"location":"https://github.com/a/c","state":{"branch":"main"}}],"version":2}' }), ['swift github.com/a/b 1.0.1']);
  assert.deepEqual(wanted({ 'Project.toml': '[deps]\nHTTP = "cd3eb016-35fb-5094-929b-558a96fad6f3"\nLinearAlgebra = "37e2e46d-f89d-539d-b4ee-838fcccc9c8e"\n[compat]\nHTTP = "1.9, 2"\njulia = "1.10"\n' }), ['julia HTTP ^1.9 || ^2']);
  assert.deepEqual(wanted({ DESCRIPTION: 'Package: a\nImports:\n    jsonlite (>= 1.8),\n    stats\nSuggests: testthat\n' }), ['cran jsonlite >=1.8', 'cran testthat  dev']);
  assert.deepEqual(wanted({ 'app.R': '# install.packages("no")\ninstall.packages(c("shiny", "stats"))\n' }), ['cran shiny']);
  assert.deepEqual(wanted({ 'conanfile.txt': '[requires]\nzlib/1.3.1\nfmt/[>=10 <11]\nmine/1.0@me/stable\n[tool_requires]\ncmake/3.30.0\n' }), ['conan zlib 1.3.1', 'conan fmt >=10 <11', 'conan cmake 3.30.0 dev']);
  assert.deepEqual(wanted({ 'conanfile.py': 'class A(ConanFile):\n    requires = "zlib/1.3.1", "fmt/10.2.1"\n    def build_requirements(self):\n        self.tool_requires("cmake/3.30.0")\n' }), ['conan zlib 1.3.1', 'conan fmt 10.2.1', 'conan cmake 3.30.0 dev']);
  for (const [name, body] of [['Project.toml', '[project]\nname = "x"'], ['DESCRIPTION', 'What this is: a note'], ['Package.resolved', 'no'], ['renv.lock', '[]']] as const) assert.deepEqual(wanted({ [name]: body }), [], name);
});

test('their versions are found in their own lists', async () => {
  const { get } = answers({
    'https://github.com/a/b.git/info/refs?service=git-upload-pack': '003f1 refs/tags/1.0.0\n003f2 refs/tags/v1.2.0\n003f3 refs/tags/v1.2.0^{}\n003f4 refs/tags/2.0.0\n',
    'https://raw.githubusercontent.com/JuliaRegistries/General/master/H/HTTP/Versions.toml': '["1.9.0"]\ngit-tree-sha1 = "a"\n\n["1.9.5"]\ngit-tree-sha1 = "b"\nyanked = true\n',
    'https://crandb.r-pkg.org/lattice2/all': { versions: { '1.8-7': {}, '1.8-9': {} } }, 'https://center2.conan.io/v2/conans/search?q=zlib/*': { results: ['zlib/1.3.1@_/_'] }, 'https://center2.conan.io/v2/conans/search?q=gone/*': { results: [] },
    'https://bioconductor.org/packages/release/bioc/html/limma.html': 'x',
  });
  const read = (url: string) => get(url), one = (kind: 'swift' | 'julia' | 'cran' | 'conan', name: string, wants: string) => resolveVersion({ kind, name, wants }, read);
  assert.deepEqual(await one('swift', 'github.com/a/b', '>=1.0.0 <2.0.0'), { state: 'found', version: '1.2.0' });
  assert.deepEqual(await one('julia', 'HTTP', '^1.9'), { state: 'found', version: '1.9.0' });
  assert.deepEqual(await one('cran', 'lattice2', '>=1.8-8'), { state: 'found', version: '1.8-9' });
  assert.deepEqual(await one('cran', 'limma', ''), { state: 'unknown' }, 'R has a second home of packages');
  assert.deepEqual(await one('cran', 'invented', ''), { state: 'missing' });
  assert.deepEqual(await one('conan', 'zlib', '1.3.1'), { state: 'found', version: '1.3.1' });
  assert.deepEqual(await one('conan', 'gone', '1.0'), { state: 'missing' });
});

test('what Dart and Elixir packages bring is followed: one version of each that all can live with, and circles end', async () => {
  forgetPackages();
  const pub = (list: Array<[string, Record<string, unknown>]>) => ({ versions: list.map(([version, dependencies]) => ({ version, pubspec: { dependencies } })) });
  const { get, asked } = answers({
    'https://pub.dev/api/packages/a': pub([['1.0.0', { b: '^1.0.0', c: '^1.0.0', flutter: { sdk: 'flutter' } }]]), 'https://pub.dev/api/packages/b': pub([['1.0.0', { d: '>=1.0.0 <2.0.0', a: 'any' }], ['2.0.0', {}]]),
    'https://pub.dev/api/packages/c': pub([['1.1.0', { d: '<=1.4.0' }]]), 'https://pub.dev/api/packages/d': pub([['1.4.0', {}], ['1.9.0', {}], ['2.0.0', {}]]),
    'https://hex.pm/api/packages/x/releases/1.0.0': { requirements: { y: { requirement: '~> 1.0 and >= 1.0.1', optional: false }, z: { requirement: '~> 1.0', optional: true } } }, 'https://hex.pm/api/packages/y': { releases: [{ version: '1.2.0' }, { version: '1.1.0' }], retirements: { '1.2.0': {} } }, 'https://hex.pm/api/packages/y/releases/1.1.0': { requirements: {} },
  });
  const signal = new AbortController().signal;
  const dart = await packageTree('pub', [{ kind: 'pub', name: 'a', version: '1.0.0' }], get, signal);
  assert.deepEqual(dart, { nodes: [{ name: 'b', version: '1.0.0', by: 'a' }, { name: 'c', version: '1.1.0', by: 'a' }, { name: 'd', version: '1.4.0', by: 'a' }], unread: [] });
  assert.deepEqual(await packageTree('hex', [{ kind: 'hex', name: 'x', version: '1.0.0' }], get, signal), { nodes: [{ name: 'y', version: '1.1.0', by: 'x' }], unread: [] });
  const before = asked.length; await packageTree('pub', [{ kind: 'pub', name: 'a', version: '1.0.0' }], get, signal); assert.equal(asked.length, before, 'a second look asks nothing');
  assert.deepEqual((await packageTree('pub', [{ kind: 'pub', name: 'gone', version: '1.0.0' }], get, signal)).unread, ['gone']);
});

test('a C++ package is looked up by name and version, and its known problems are said to be unread', async () => {
  forgetPackages();
  const { get, asked } = answers({ 'https://center2.conan.io/v2/conans/search?q=zlib/*': { results: ['zlib/1.3.1@_/_'] } });
  const report = await packageReport([{ kind: 'conan', name: 'zlib', wants: '1.3.1' }], get);
  assert.deepEqual([report.problems, report.checked, report.unchecked[0]], [[], 1, 'known problems of zlib']);
  assert.ok(!asked.some((url) => url.includes('osv')));
});
