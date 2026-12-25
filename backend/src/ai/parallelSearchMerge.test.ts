import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSearchResults } from './parallelApproval.js';

const page = (path: string, excerpt = 'text') => ({ url: 'https://example.com/' + path, excerpts: [excerpt] });

test('each search contributes in turn and a page appears once', () => {
  const first = { results: [page('a'), page('b'), page('c')] };
  mergeSearchResults(first, [{ results: [page('b'), page('d')] }, { results: [page('e')] }]);
  assert.deepEqual(first.results.map(item => item.url.at(-1)), ['a', 'b', 'e', 'd', 'c']);
});

test('a single search is left exactly as it was', () => {
  const only = { results: [page('a'), page('a')] };
  mergeSearchResults(only, []);
  assert.equal(only.results.length, 2);
});

test('merged evidence stays inside the storage bound', () => {
  const first = { results: [page('a', 'x'.repeat(600))] };
  mergeSearchResults(first, [{ results: [page('b', 'y'.repeat(600)), page('c')] }], 900);
  assert.deepEqual(first.results.map(item => item.url.at(-1)), ['a', 'c']);
});

test('found pages are told while the private copy is stored, and the results are handed on only after it', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('./black-hole/webIntelligence.ts', import.meta.url), 'utf8');
  const told = source.indexOf('onSources?.('), stored = source.indexOf('await stored;'), handed = source.indexOf('return {', stored);
  assert.ok(told > 0 && told < stored && stored < handed);
});
