import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsEngineFrame } from './isolatedPreview';

test('a page that loads an engine or builds code at run time is shown in the run frame', () => {
  assert.equal(needsEngineFrame('<script>import("https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.29.0/+esm")</script>'), true);
  assert.equal(needsEngineFrame('<script>var get = new Function("address", "return import(address)")</script>'), true);
  assert.equal(needsEngineFrame('<script src="https://esm.sh/hyparquet"></script>'), true);
});

test('a plain page stays in the ordinary preview frame', () => {
  assert.equal(needsEngineFrame('<h1>Hello</h1><script>document.title = "x"</script>'), false);
  assert.equal(needsEngineFrame(''), false);
});
