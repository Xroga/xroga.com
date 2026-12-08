import assert from 'node:assert/strict';
import test from 'node:test';
import { connectCommand, systemOf } from './store';

test('the Mac and Linux line fetches the helper from this site and hands it the key', () => {
  assert.equal(connectCommand('ab12', 'https://example.test'), 'curl -fsSL https://example.test/connect/unix.py | XROGA_KEY=ab12 python3');
});

test('the system is told apart, and a phone is not mistaken for a computer', () => {
  assert.equal(systemOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'unix');
  assert.equal(systemOf('Mozilla/5.0 (X11; Linux x86_64)'), 'unix');
  assert.equal(systemOf('Mozilla/5.0 (Linux; Android 15; Pixel)'), 'phone');
  assert.equal(systemOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'phone');
});
