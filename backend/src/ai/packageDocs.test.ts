import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changesBetween, readPackageDocs } from './packageDocs.js';

test('package docs come from the registry, by name only', async () => {
  const asked: string[] = [];
  const get = (async (url: string) => { asked.push(url); return new Response(JSON.stringify(url.includes('pypi') ? { info: { version: '3.1', description: 'Flask docs' } } : { 'dist-tags': { latest: '7.0' }, readme: 'Router docs' })); }) as typeof fetch;
  const text = await readPackageDocs(['react-router', 'pypi flask', 'http://evil/x', '../secret'], get);
  assert.deepEqual(asked, ['https://registry.npmjs.org/react-router', 'https://pypi.org/pypi/flask/json']);
  assert.match(text, /current version 7\.0[\s\S]*Router docs[\s\S]*current version 3\.1/);
});

test('a topic brings the readme sections about it, not only the opening', async () => {
  const readme = 'Intro\n\n## Install\n' + 'x '.repeat(4000) + '\n## Streaming responses\nCall stream() to read tokens.\n';
  const get = (async () => new Response(JSON.stringify({ 'dist-tags': { latest: '2.0.0' }, readme }))) as unknown as typeof fetch;
  assert.match(await readPackageDocs(['demo streaming'], get), /Call stream\(\) to read tokens/);
  assert.doesNotMatch(await readPackageDocs(['demo'], get), /Call stream/);
});

test('a package whose registry entry has no readme is read from the files it ships', async () => {
  const get = (async (url: string) => {
    if (url.startsWith('https://registry.npmjs.org/')) return Response.json({ 'dist-tags': { latest: '9.1.0' }, versions: { '8.4.0': {}, '8.5.1': {}, '9.1.0': {} }, readme: '' });
    if (url.includes('data.jsdelivr.com')) return Response.json({ files: [{ name: '/readme.md', size: 10 }, { name: '/docs/webhooks.md', size: 10 }, { name: '/CHANGELOG.md', size: 10 }, { name: '/types/index.d.ts', size: 10 }] });
    if (url.endsWith('/readme.md')) return new Response('# Pay\nHow to start');
    if (url.endsWith('/docs/webhooks.md')) return new Response('# Webhooks\nVerify the signature');
    if (url.endsWith('/types/index.d.ts')) return new Response('export interface Other { a: 1 }\nexport function constructWebhook(body: string): Event;\n');
    return new Response('', { status: 404 });
  }) as typeof fetch;
  const text = await readPackageDocs(['pay webhooks'], get);
  assert.match(text, /current version 9\.1\.0[\s\S]*How to start[\s\S]*Verify the signature[\s\S]*constructWebhook/);
  assert.doesNotMatch(text, /interface Other/);
  assert.match(await readPackageDocs(['pay@8'], get), /version 8\.5\.1 \(the current one is 9\.1\.0\)/);
});

test('a package with no documentation at all says so instead of looking answered', async () => {
  const get = (async (url: string) => (url.includes('registry') ? Response.json({ 'dist-tags': { latest: '1.0.0' } }) : new Response('', { status: 404 }))) as typeof fetch;
  assert.match(await readPackageDocs(['bare thing'], get), /ships no documentation, so look it up with "web: bare thing"/);
});

test('an upgrade tells what breaks between two releases and nothing outside them', async () => {
  const log = '# Changes\n\n## 4.1.0\n- newer than asked\n\n## [3.0.0](x) (2026-01-01)\n- Removed old()\n- Added fresh()\n\n## 2.5.0\n- Added a colour\n- Deprecated old()\n\n## 2.4.1-beta.1\n- removed in beta\n\n## 2.0.0\n- Removed ancient()\n';
  assert.match(changesBetween(log, '2.0.0', '3'), /3\.0\.0[\s\S]*Added fresh[\s\S]*2\.5\.0[\s\S]*Deprecated old/);
  assert.doesNotMatch(changesBetween(log, '2.0.0', '3'), /colour|ancient|beta|newer/);
  const get = (async (url: string) => {
    if (url.startsWith('https://registry')) return Response.json({ 'dist-tags': { latest: '4.1.0' }, versions: { '2.0.0': { peerDependencies: { react: '>=17' } }, '3.0.0': { peerDependencies: { react: '>=19' } }, '3.0.1-rc.1': {}, '4.1.0': {} }, repository: { url: 'git+https://github.com/o/r.git', directory: 'packages/kit' } });
    if (url.includes('data.jsdelivr')) return Response.json({ files: [{ name: '/dist/index.d.ts', size: 10 }] });
    if (url.endsWith('kit@2.0.0/dist/index.d.ts')) return new Response('export declare function old(): void;\nexport { a as same, type T };');
    if (url.endsWith('kit@3.0.0/dist/index.d.ts')) return new Response('export declare function fresh(): void;\nexport { same, T };');
    if (url.endsWith('/packages/kit/CHANGELOG.md')) return new Response(log);
    return new Response('', { status: 404 });
  }) as typeof fetch;
  const said = await readPackageDocs(['upgrade kit 2.0 to 3'], get);
  assert.match(said, /from 2\.0\.0 to 3\.0\.0[\s\S]*react >=17 → >=19[\s\S]*No longer given out by its main types: old\.[\s\S]*New in its main types: fresh\.[\s\S]*Removed old\(\)/);
  assert.match(await readPackageDocs(['upgrade kit 9 to 10'], get), /no release 9/);
});

test('the code of a package is searched at the version in use, what makes the name before what uses it', async () => {
  const asked: string[] = [];
  const get = (async (url: string) => {
    asked.push(url);
    if (url.includes('/resolved?specifier=4')) return Response.json({ version: '4.2.1' });
    if (url.includes('structure=flat')) return Response.json({ files: [{ name: '/dist/use.js', size: 40 }, { name: '/dist/make.js', size: 60 }, { name: '/dist/make.min.js', size: 9 }, { name: '/dist/make.d.ts', size: 9 }] });
    if (url.endsWith('/use.js')) return new Response('import { parseCookie } from "./make.js";\nparseCookie(value);');
    if (url.endsWith('/make.js')) return new Response('export function parseCookie(value) {\n  if (!value) throw new TypeError("Cookie value is empty");\n}');
    return new Response('', { status: 404 });
  }) as typeof fetch;
  const text = await readPackageDocs(['source jar@4 parseCookie'], get);
  assert.match(text, /jar 4\.2\.1/);
  assert.ok(text.indexOf('/dist/make.js, line 1') < text.indexOf('/dist/use.js'), text);
  assert.ok(!asked.some((url) => /min\.js|\.d\.ts/.test(url)));
  assert.match(await readPackageDocs(['source jar@4 "Cookie value is empty"'], get), /make\.js, line 2/);
  assert.match(await readPackageDocs(['source jar@4 nothingLikeIt'], get), /not in the published code of jar 4\.2\.1/);
});

test('Python packages, crates and GitHub projects of any language are read at their version too', async () => {
  const asked: string[] = [];
  const get = (async (url: string) => {
    asked.push(url);
    if (url === 'https://pypi.org/pypi/spoon/json') return Response.json({ info: { project_urls: { Funding: 'https://github.com/sponsors/ann', Source: 'https://github.com/ann/spoon-py' } }, releases: { '1.0': [], '2.0.0': [], '2.1.0rc1': [] } });
    if (url === 'https://pypi.org/pypi/spoon/1.0/json') return Response.json({ info: { requires_python: '>=3.7', requires_dist: ['Jinja2>=2', 'tests; extra == "dev"'] } });
    if (url === 'https://pypi.org/pypi/spoon/2.0.0/json') return Response.json({ info: { requires_python: '>=3.10', requires_dist: ['jinja2>=3'] } });
    if (url === 'https://raw.githubusercontent.com/ann/spoon-py/HEAD/CHANGES.rst') return new Response('Version 2.0.0\n-------------\n\n- Removed stir()\n\nVersion 1.0\n-----------\n\n- First, removed nothing\n');
    if (url === 'https://crates.io/api/v1/crates/fork') return Response.json({ crate: { repository: 'https://github.com/ann/fork' } });
    if (url.includes('/resolved?specifier=')) return Response.json({ version: '1.2.3' });
    if (url.includes('gh/ann/spoon-py@1.2.3?')) return Response.json({ files: [{ name: '/docs_src/stir.py', size: 5 }, { name: '/spoon/stir.py', size: 50 }] });
    if (url.includes('gh/ann/fork@1.2.3?')) return Response.json({ files: [{ name: '/src/lib.rs', size: 50 }] });
    if (url.includes('gh/bob/pot@1.2.3?')) return Response.json({ files: [{ name: '/pot.go', size: 50 }, { name: '/pot_test.go', size: 5 }] });
    if (url.endsWith('/spoon/stir.py')) return new Response('def stir(cup):\n    return cup');
    if (url.endsWith('/src/lib.rs')) return new Response('pub fn eat() {}');
    if (url.endsWith('/pot.go')) return new Response('func (p *Pot) Boil() error {\n\treturn nil\n}');
    return new Response('', { status: 404 });
  }) as typeof fetch;
  assert.match(await readPackageDocs(['source pypi spoon==1.2 stir'], get), /spoon 1\.2\.3[\s\S]*\/spoon\/stir\.py, line 1/);
  assert.match(await readPackageDocs(['source crates fork@1 eat'], get), /\/src\/lib\.rs, line 1/);
  assert.match(await readPackageDocs(['source https://github.com/bob/pot@v1.2.3 Boil'], get), /\/pot\.go, line 1/);
  assert.ok(!asked.some((url) => /docs_src\/|_test\.go/.test(url)));
  const said = await readPackageDocs(['upgrade pypi spoon 1.0 to 2'], get);
  assert.match(said, /from 1\.0 to 2\.0\.0[\s\S]*Python >=3\.7 → >=3\.10; jinja2 >=2 → >=3\.[\s\S]*Removed stir\(\)/);
  assert.doesNotMatch(said, /First|sponsors/);
});
