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
