import assert from 'node:assert/strict';
import test from 'node:test';
import { announce, runsHere, whileLeased, type LeaseApi } from './leases';

test('a save waits for the other device, says who has it, then releases', async () => {
  const seen: string[] = [];
  let asks = 0;
  const api: LeaseApi = {
    take: async () => (++asks < 3 ? { held: false, by: 'Saving shop' } : { held: true }),
    release: async () => { seen.push('released'); },
  };
  await whileLeased('github:shop', 'Saving shop', by => seen.push('waiting:' + by), async () => { seen.push('saved'); }, api, async () => undefined);
  assert.deepEqual(seen, ['waiting:Saving shop', 'saved', 'released']);
});

test('work goes on when the service cannot be reached', async () => {
  const api: LeaseApi = { take: async () => { throw new Error('offline'); }, release: async () => { throw new Error('offline'); } };
  assert.equal(await whileLeased('github:shop', 'x', () => assert.fail(), async () => 7, api), 7);
  announce('1', 'x', api)();
});

test('a task this page runs is known as its own, also while an old hold of it is still there', () => {
  const api: LeaseApi = { take: async () => ({ held: false, by: 'before the reload' }), release: async () => undefined };
  const over = announce('computer-7', 'Make a game', api);
  assert.equal(runsHere('run:computer-7'), true); assert.equal(runsHere('run:computer-8'), false);
  over(); assert.equal(runsHere('run:computer-7'), false);
});

test('after a reload the hold the tab had before is its own, another device is not', async () => {
  const kept = new Map([['xroga-tab', 'before-reload']]);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } });
  const fresh = await import(`./leases?reload=${Date.now()}`) as typeof import('./leases');
  assert.equal(fresh.holdsHere('before-reload'), true);
  assert.equal(fresh.holdsHere(fresh.holderId()), true);
  assert.equal(fresh.holdsHere('phone'), false);
  assert.notEqual(fresh.holderId(), 'before-reload', 'who may work is still decided by a new name');
  assert.equal(kept.get('xroga-tab'), fresh.holderId());
});
