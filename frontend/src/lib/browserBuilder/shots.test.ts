import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Disk } from './builderStore';
import { createShots } from './shots';

const disk = (held = new Map<string, string>()): Disk => ({
  all: async () => Object.fromEntries(held), put: async (key, value) => { held.set(key, value); },
  get: async (key) => held.get(key), del: async (key) => { held.delete(key); },
});

test('test pictures come back after a reload, and only the latest are kept', async () => {
  const kept = new Map<string, string>(), first = createShots(disk(kept));
  for (let i = 0; i < 9; i++) await first.add('a', `p${i}`, 'phone');
  await first.add('a', 'p8', 'phone');
  const after = createShots(disk(kept));
  await after.load();
  assert.deepEqual(after.get('a')!.map((shot) => shot.picture), ['p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
  for (let i = 0; i < 9; i++) await after.add(`b${i}`, 'x', 'phone');
  const last = createShots(disk(kept));
  await last.load();
  assert.equal(last.get('a'), undefined);
  assert.equal(last.get('b8')!.length, 1);
});

test('a device that cannot save still shows the picture', async () => {
  const shots = createShots({ ...disk(), get: async () => { throw new Error('full'); }, put: async () => { throw new Error('full'); } });
  await shots.add('a', 'p', 'phone').catch(() => assert.fail('must not fail the build'));
  assert.equal(shots.get('a')!.length, 1);
});
