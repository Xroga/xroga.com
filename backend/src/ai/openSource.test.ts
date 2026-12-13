import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOpenSource } from './openSource.js';

const asked: string[] = [];
const get = (async (address: string) => {
  asked.push(address);
  if (address.includes('/search/')) return Response.json({ items: [{ full_name: 'a/tool', stargazers_count: 5, description: 'does it', license: { spdx_id: 'MIT' } }] });
  if (address.endsWith('/a/tool/HEAD/SKILL.md')) return new Response('How to do it');
  if (address.endsWith('/git/trees/HEAD?recursive=1')) return Response.json({ tree: [{ path: 'src/run.ts', type: 'blob' }] });
  if (address === 'https://api.github.com/repos/a/tool') return Response.json({ license: { spdx_id: 'MIT' } });
  return new Response('', { status: 404 });
}) as unknown as typeof fetch;

test('a capability is searched for and the best repository guide is read', async () => {
  const notes = await readOpenSource(['turn a video into captions'], get);
  assert.match(notes, /a\/tool \(5 stars, licence MIT\)/);
  assert.match(notes, /How to do it/);
});

test('a named repository is read with its files, and only GitHub is ever asked', async () => {
  const notes = await readOpenSource(['https://github.com/a/tool'], get);
  assert.match(notes, /licence MIT/);
  assert.match(notes, /src\/run\.ts/);
  await readOpenSource(['https://evil.example/x/y', 'a/tool/../../x'], get);
  assert.ok(asked.every((address) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(address) && !new URL(address).pathname.includes('..')));
});

test('a directory is searched by entry and by its heading', async () => {
  const list = (async () => new Response('### Weather\n| [Sky](https://sky.example) | Forecasts | No | Yes |\n### Cats\n| [Meow](https://cat.example) | Facts | No | Yes |')) as unknown as typeof fetch;
  const notes = await readOpenSource(['api weather'], list);
  assert.match(notes, /Sky/);
  assert.doesNotMatch(notes, /Meow/);
});
