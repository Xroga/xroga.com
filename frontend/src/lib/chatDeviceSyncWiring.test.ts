import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

test('a signed-in shell brings the chats to the device with nothing to press', () => {
  assert.match(read('components/bootstrap/UserCacheScopeBootstrap.tsx'), /\{userId !== 'guest' && <ChatDeviceSync userId=\{userId\} \/>\}/);
  assert.match(read('components/bootstrap/ChatDeviceSync.tsx'), /syncChatsToDevice\(userId,/);
  assert.match(read('app/(shell)/layout.tsx'), /<UserCacheScopeBootstrap userId=\{user\?\.id \?\? 'guest'\} \/>/);
});
