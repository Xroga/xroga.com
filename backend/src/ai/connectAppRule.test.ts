import assert from 'node:assert/strict';
import test from 'node:test';
import { connectAppRule } from './nativeOpenUiPrompt.js';

test('the chat model draws a Connect card only for an app the person wants used, under the Xroga name', () => {
  assert.match(connectAppRule, /never because an app is named in passing/);
  assert.match(connectAppRule, /Xroga Connect; never name any provider behind it/);
  assert.doesNotMatch(connectAppRule, /composio/i);
});
