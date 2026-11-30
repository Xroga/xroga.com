import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildInlinePreviewDocument, PREVIEW_FRAME_SANDBOX } from './landingPreview';

const unescape = (text: string) => text.replace(/&quot;/g, '"').replace(/&amp;/g, '&');

test('generated code is only ever inside a frame with no origin', () => {
  assert.doesNotMatch(PREVIEW_FRAME_SANDBOX, /allow-same-origin|allow-popups-to-escape-sandbox/);
  const page = buildInlinePreviewDocument('<h1 data-x="a&b">Hi</h1><script>parent.localStorage</script>', 'h1{color:red}', '"></iframe><script>top</script>');
  // The outer page holds one frame and nothing that runs.
  const outer = page.replace(/srcdoc="[^"]*"/, 'srcdoc=""');
  assert.equal(outer.match(/<iframe/g)!.length, 1);
  assert.doesNotMatch(outer, /<script|<h1|allow-same-origin/);
  assert.ok(outer.includes(`sandbox="${PREVIEW_FRAME_SANDBOX}"`));
  const inner = unescape(/srcdoc="([^"]*)"/.exec(page)![1]!);
  assert.match(inner, /<h1 data-x="a&b">Hi<\/h1>/);
  assert.match(inner, /color:red/);
});

test('a built page that saves data still works, in memory', () => {
  const page = unescape(buildInlinePreviewDocument('<p>x</p>', '', ''));
  const script = /<script>(\['localStorage'[\s\S]*?)<\/script>/.exec(page)![1]!;
  const window: Record<string, unknown> = {};
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, get() { throw new Error('SecurityError'); } });
  runInNewContext(script, { window, Map, Array, Object, String });
  const store = window.localStorage as { setItem(k: string, v: unknown): void; getItem(k: string): string | null; length: number };
  store.setItem('count', 2);
  assert.equal(store.getItem('count'), '2');
  assert.equal(store.length, 1);
});
