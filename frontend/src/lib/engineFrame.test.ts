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

test('a page that loads its engine from unpkg or cdnjs also opens in the run frame', () => {
  assert.equal(needsEngineFrame('<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js"}}</script>'), true);
  assert.equal(needsEngineFrame('<script src="https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.0/p5.min.js"></script>'), true);
});

test('a page that calls a web API opens in the run frame, which lets https requests through', async () => {
  const { readFileSync } = await import('node:fs');
  assert.equal(needsEngineFrame('<script>fetch("https://api.nobelprize.org/2.1/nobelPrize/phy/2020").then(r => r.json())</script>'), true);
  assert.equal(needsEngineFrame('<script>var x = new XMLHttpRequest()</script>'), true);
  assert.equal(needsEngineFrame('<script>new WebSocket("wss://example.com/live")</script>'), true);
  assert.equal(needsEngineFrame('<p>fetching dinner</p>'), false);
  const config = readFileSync(new URL('../../next.config.mjs', import.meta.url), 'utf8');
  assert.match(config, /connect-src https: wss: /);
  assert.match(config, /sandbox allow-scripts allow-forms; default-src 'none'/);
  assert.doesNotMatch(config, /allow-same-origin/);
});
