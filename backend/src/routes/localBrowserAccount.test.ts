import assert from 'node:assert/strict';
import test from 'node:test';
import { localBrowserAccountAllowed } from './localBrowserDevice.js';

test('the extension is open to listed accounts, to everyone with a star, and to nobody when unset in production', () => {
  const before = { ids: process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS, env: process.env.NODE_ENV };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS;
    assert.equal(localBrowserAccountAllowed('a'), false);
    process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS = 'a';
    assert.deepEqual([localBrowserAccountAllowed('a'), localBrowserAccountAllowed('b')], [true, false]);
    process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS = '*';
    assert.equal(localBrowserAccountAllowed('b'), true);
  } finally {
    if (before.ids === undefined) delete process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS; else process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS = before.ids;
    process.env.NODE_ENV = before.env;
  }
});
