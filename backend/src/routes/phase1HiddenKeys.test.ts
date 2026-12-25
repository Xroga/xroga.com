import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { hideTypedKeys } from './phase1HiddenKeys.js';

test('a key typed into a message, its history or its goal is masked and the words are kept', () => {
  const key = 'sk-abcdefghijklmnopqrstuv';
  const req = { body: { message: `Why does my key ${key} fail?`, history: [{ role: 'user', content: 'Authorization: Bearer abc.def123456' }],
    goalContract: { goal: `use ${key}` }, attachments: [{ name: 'a.txt', content: key }], stream: true } };
  let passed = false;
  hideTypedKeys(req as never, {} as never, () => { passed = true; });
  assert.ok(passed);
  const { attachments, ...read } = req.body;
  assert.equal(containsCredentialSecretText(JSON.stringify(read)), false);
  assert.match(read.message, /^Why does my key \[key hidden\] fail\?$/);
  assert.equal(read.stream, true);
  assert.equal(attachments[0]!.content, key);
});

test('ordinary messages are unchanged, and masking runs before every Workspace answer route', () => {
  const req = { body: { message: 'How does a Bearer token work?', history: [] } };
  hideTypedKeys(req as never, {} as never, () => {});
  assert.equal(req.body.message, 'How does a Bearer token work?');
  assert.match(readFileSync(new URL('../index.ts', import.meta.url), 'utf8'), /phase1AuthMiddleware,\s*phase1HiddenKeysRouter,\s*phase1ChatProgressRouter/);
});
