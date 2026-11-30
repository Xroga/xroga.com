import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildInlinePreviewDocument, PREVIEW_FRAME_SANDBOX } from './landingPreview';

const component = (name: string) => readFileSync(new URL(`../components/terminal/${name}.tsx`, import.meta.url), 'utf8');

test('built code shown from its source has no origin, so it cannot reach sign-in or storage', () => {
  assert.doesNotMatch(PREVIEW_FRAME_SANDBOX, /allow-same-origin/);
  for (const name of ['BuildCodeSandbox', 'FullscreenPreviewModal', 'ProjectPreviewDock', 'DevWorkspacePanel']) {
    const source = component(name);
    assert.match(source, /sandbox=\{PREVIEW_FRAME_SANDBOX\}/, name);
    // Every frame fed from source text uses that sandbox.
    for (const frame of source.match(/<iframe[^>]*?srcDoc=[\s\S]*?\/>/g) ?? []) assert.doesNotMatch(frame, /allow-same-origin/, name);
  }
});

test('a built page that saves data still works, in memory', () => {
  const page = buildInlinePreviewDocument('<p>x</p>', '', '');
  const script = /<script>(\['localStorage'[\s\S]*?)<\/script>/.exec(page)![1]!;
  const window: Record<string, unknown> = {};
  Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  runInNewContext(script, { window, Map, Array, Object, String });
  const store = window.localStorage as { setItem(k: string, v: unknown): void; getItem(k: string): string | null; length: number };
  store.setItem('count', 2);
  assert.equal(store.getItem('count'), '2');
  assert.equal(store.length, 1);
});
