import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { PREVIEW_FRAME_SANDBOX, withMemoryStorage } from './isolatedPreview';

test('the workspace preview of generated source has no origin, so it cannot reach sign-in or storage', () => {
  assert.doesNotMatch(PREVIEW_FRAME_SANDBOX, /allow-same-origin|escape-sandbox/);
  const panel = readFileSync(new URL('../components/terminal/DevWorkspacePanel.tsx', import.meta.url), 'utf8');
  const frames = panel.split('<iframe').filter(frame => frame.includes('srcDoc='));
  assert.equal(frames.length, 1);
  assert.match(frames[0]!.split('/>')[0]!, /sandbox=\{PREVIEW_FRAME_SANDBOX\}/);
});

test('a built page that saves data still works, in memory, before its own code runs', () => {
  const page = withMemoryStorage('<!DOCTYPE html><html><head><title>x</title></head><body><script>run()</script></body></html>');
  assert.ok(page.indexOf("['localStorage'") < page.indexOf('run()'));
  const script = /<script>(\['localStorage'[\s\S]*?)<\/script>/.exec(page)![1]!;
  const window: Record<string, unknown> = {};
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, get() { throw new Error('SecurityError'); } });
  runInNewContext(script, { window, Map, Array, Object, String });
  const store = window.localStorage as { setItem(k: string, v: unknown): void; getItem(k: string): string | null; length: number };
  store.setItem('count', 2);
  assert.equal(store.getItem('count'), '2');
  assert.equal(store.length, 1);
});

test('what a previewed build saves is given back when its preview is loaded again, and only to that build', () => {
  const heard: Array<(event: { origin: string; data: unknown }) => void> = [];
  Object.assign(globalThis, { window: { addEventListener: (_: string, listen: (event: { origin: string; data: unknown }) => void) => heard.push(listen) } });
  const load = (key: string) => {
    const script = /<script>(\['localStorage'[\s\S]*?)<\/script>/.exec(withMemoryStorage('<html><head></head><body></body></html>', key))![1]!;
    const window: Record<string, unknown> = {};
    for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, get() { throw new Error('SecurityError'); } });
    runInNewContext(script, { window, parent: { postMessage: (data: unknown) => heard.forEach((listen) => listen({ origin: 'null', data: JSON.parse(JSON.stringify(data)) })) }, Map, Array, Object, String });
    return window.localStorage as { setItem(k: string, v: string): void; getItem(k: string): string | null };
  };
  load('one').setItem('tasks', '</script><b>');
  assert.equal(load('one').getItem('tasks'), '</script><b>');
  assert.equal(load('two').getItem('tasks'), null);
  delete (globalThis as { window?: unknown }).window;
});
