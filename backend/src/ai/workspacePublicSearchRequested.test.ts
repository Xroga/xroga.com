import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspacePublicSearchQuery } from './workspacePublicSearch.js';

const long = '@Web search The next research step is finding more GitHub repositories for browser-local compilation and WASM runtimes. '
  + 'Our main concern is not cost. We need system repositories so our system adapts and knows what runs on the user device.';

test('an asked-for search with a long, loosely worded request still searches', () => {
  const result = workspacePublicSearchQuery(long);
  assert.ok(result);
  assert.match(result.query, /GitHub repositories/);
  assert.doesNotMatch(result.query, /@web/i);
  assert.ok([...result.query].length <= 128);
  const planned = workspacePublicSearchQuery('compare things', false, 'browser local compilation '.repeat(20));
  assert.ok(planned && [...planned.query].length <= 128);
});

test('secrets, opt-outs, a planner with no public subject and unasked prompts are still not searched', () => {
  assert.equal(workspacePublicSearchQuery('@Web search use key sk-proj-ABCDEF1234567890ABCDEF1234567890 to find repos'), undefined);
  assert.equal(workspacePublicSearchQuery('@Web search nothing. Do not search the web.'), undefined);
  assert.equal(workspacePublicSearchQuery(long, false, null), undefined);
  assert.equal(workspacePublicSearchQuery('@Web search summarise my crm records'), undefined);
  assert.equal(workspacePublicSearchQuery(long + ' Here is the customer account number 123-45-6789.'), undefined);
});

test('a pressed web search button searches for a single word too', () => {
  assert.deepEqual(workspacePublicSearchQuery('@Web search narwhals'), { query: 'narwhals', officialDomains: [] });
});
