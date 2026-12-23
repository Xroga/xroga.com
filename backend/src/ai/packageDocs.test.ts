import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPackageDocs } from './packageDocs.js';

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
