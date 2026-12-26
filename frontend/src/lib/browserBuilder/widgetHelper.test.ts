import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELPERS, withHelpers } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = new Function(HELPERS['xroga-widget']!.body + 'return { chatWidget, widgetFile, allowedSite };')() as any;

test('only listed websites may use the chat', () => {
  const sites = ['https://shop.example', 'https://*.shop.example', 'http://localhost:3000/'];
  for (const from of ['https://shop.example', 'https://www.shop.example', 'http://localhost:3000']) assert.equal(w.allowedSite(from, sites)['Access-Control-Allow-Origin'], from);
  for (const from of ['http://shop.example', 'https://shop.example.evil.test', 'https://evilshop.example', 'https://shop.example:8443', 'null', undefined, '*']) assert.equal(w.allowedSite(from, sites), null, String(from));
  assert.equal(w.allowedSite('https://a.example', []), null);
});
test('the script for other websites is whole, and a setting cannot break out of it', () => {
  const file = w.widgetFile({ url: 'https://app.example/api/chat', title: '</script><b>\u2028' });
  assert.doesNotMatch(file, /<\/script>|\u2028/);
  assert.doesNotThrow(() => new Function(file));
  assert.throws(() => w.widgetFile({ url: '/api/chat' }), /full address/);
});
test('a build that imports it gets the file', () => {
  assert.match(withHelpers({ 'src/main.js': "import { chatWidget } from './xroga-widget.js';" })['src/xroga-widget.js']!, /export \{ chatWidget, widgetFile, allowedSite \}/);
});
