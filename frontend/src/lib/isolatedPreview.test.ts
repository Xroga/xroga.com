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
