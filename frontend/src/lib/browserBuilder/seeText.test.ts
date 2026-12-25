import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The check helper `see` ran in the preview and compared case-sensitively, so a label the page shows in capitals
// (text-transform: uppercase) was reported as never shown and the builder repaired a working app five times.
test('see() finds text however the page capitalises or spaces it', async () => {
  const source = readFileSync(new URL('./programs.ts', import.meta.url), 'utf8');
  const code = /window\.see=async function\(text\)\{.*?\};'/.exec(source)![0].replace(/'$/, '').replace(/\\\\/g, '\\');
  const window: Record<string, unknown> = {};
  const document = { body: { innerText: 'YOUR   SHORT\nLINK  http://x' } };
  const wait = () => Promise.resolve();
  await new Function('window', 'document', 'wait', code + ';return window.see("Your short link")')(window, document, wait).then((ok: unknown) => assert.equal(ok, true));
  await assert.rejects(new Function('window', 'document', 'wait', code + ';return window.see("Something else")')(window, document, wait), /never showed Something else/);
});
