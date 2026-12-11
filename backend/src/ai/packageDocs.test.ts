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
