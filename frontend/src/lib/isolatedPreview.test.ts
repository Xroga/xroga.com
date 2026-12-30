import test from 'node:test';
import assert from 'node:assert/strict';
import { withMemoryStorage } from './isolatedPreview';

test('the frame stand-ins come before the page and cover storage, address changes and cookies', () => {
  const html = withMemoryStorage('<html><head><title>x</title></head><body><script>app()</script></body></html>');
  const first = html.indexOf('app()');
  for (const part of ['localStorage', 'sessionStorage', 'pushState', 'replaceState', 'document.cookie']) {
    const at = html.indexOf(part);
    assert.ok(at > 0 && at < first, `${part} is handled before the page's own code`);
  }
  // Only a SecurityError is swallowed: a real mistake in the page's own call is still raised.
  assert.match(html, /x\.name!=='SecurityError'\)throw x/);
});

test('what a previewed app saves is kept for the tab, so a workspace reload gives it back', () => {
  const store = new Map<string, string>([['xroga-preview-data:kept-build', JSON.stringify([['tasks', 'Doodh lana'], [1, 2]])]]);
  const heard: Array<(event: unknown) => void> = [];
  const before = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    addEventListener: (_: string, listen: (event: unknown) => void) => { heard.push(listen); },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } },
  };
  try {
    const page = '<html><head></head><body></body></html>';
    assert.match(withMemoryStorage(page, 'kept-build'), /Doodh lana/);
    assert.match(withMemoryStorage(page, 'other-build'), /new Map\(name==='localStorage'\?\[\]:\[\]\)/);
    heard[0]!({ origin: 'null', data: { xrogaData: 'kept-build', entries: [['tasks', 'Chai']] } });
    assert.equal(store.get('xroga-preview-data:kept-build'), JSON.stringify([['tasks', 'Chai']]));
    // A page with an origin, or a build the workspace never showed, is not listened to.
    heard[0]!({ origin: 'https://example.com', data: { xrogaData: 'kept-build', entries: [] } });
    heard[0]!({ origin: 'null', data: { xrogaData: 'never-shown', entries: [['a', 'b']] } });
    assert.equal(store.size, 1);
    heard[0]!({ origin: 'null', data: { xrogaData: 'kept-build', entries: [] } });
    assert.equal(store.size, 0);
  } finally { (globalThis as { window?: unknown }).window = before; }
});
