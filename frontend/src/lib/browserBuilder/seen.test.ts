import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('a failed check tells what was on screen, once, and the helper is valid script', () => {
  const source = readFileSync(new URL('./programs.ts', import.meta.url), 'utf8');
  const line = source.split('\n').find((text) => text.startsWith('const SEEN = '))!;
  const code = new Function('return ' + line.slice('const SEEN = '.length).replace(/;\s*$/, ''))() as string;
  const nodes = [{ tagName: 'BUTTON', id: 'save', innerText: 'Save  order', getAttribute: () => null, getClientRects: () => [1] }];
  const window: { __seen?: () => string } = {};
  new Function('window', 'document', code)(window, { body: { querySelectorAll: () => nodes } });
  assert.equal(window.__seen!(), 'button#save “Save order”');
  assert.match(source, /On screen when it failed/);
});
