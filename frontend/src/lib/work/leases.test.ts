import assert from 'node:assert/strict';
import test from 'node:test';
import { announce, whileLeased, type LeaseApi } from './leases';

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
