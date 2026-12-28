import assert from 'node:assert/strict';
import test from 'node:test';

// Its own file on purpose: every test file is its own process, so the module is loaded here for the first time,
// after the remembered tab name is in place, exactly as after a reload.
test('after a reload the hold the tab had before is its own, another device is not', async () => {
  const kept = new Map([['xroga-tab', 'before-reload']]);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } });
  const fresh = await import('./leases');
  assert.equal(fresh.holdsHere('before-reload'), true);
  assert.equal(fresh.holdsHere(fresh.holderId()), true);
  assert.equal(fresh.holdsHere('phone'), false);
  assert.notEqual(fresh.holderId(), 'before-reload', 'who may work is still decided by a new name');
  assert.equal(kept.get('xroga-tab'), fresh.holderId());
});
