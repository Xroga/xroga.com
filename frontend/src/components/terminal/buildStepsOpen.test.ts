import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('a running build shows its steps without being asked; a chat reply stays folded', () => {
  assert.match(readFileSync(new URL('./TerminalLiveActivity.tsx', import.meta.url), 'utf8'), /startOpen=\{Boolean\(todos\?\.length\)\}/);
});
