import { describe, expect, it } from 'vitest';
import { TabLocks, WriteFence } from '../core/lock';

// The review's release gate, scaled to a unit test: each race is repeated 100 times with a different event order.
const REPEATS = 100;
const pause = (n: number) => new Promise<void>(r => setTimeout(r, n));

describe('races, repeated with varied order', () => {
  it('writes on one tab never overlap, whatever order they arrive and finish in', async () => {
    let overlaps = 0;
    for (let round = 0; round < REPEATS; round++) {
      const locks = new TabLocks();
      let running = 0;
      const jobs = Array.from({ length: 6 }, (_, i) =>
        (async () => {
          await pause((round * 7 + i * 3) % 4);
          await locks.run(1, async () => {
            running++;
            if (running > 1) overlaps++;
            await pause((round + i) % 3);
            running--;
          });
        })(),
      );
      await Promise.all(jobs);
    }
    expect(overlaps).toBe(0);
    // 100 rounds of real timers: about 2 s alone, but the full suite runs files side by side, so it gets room to finish all rounds.
  }, 120_000);

  it('independent tabs always make progress while another is held', async () => {
    let blockedOther = 0;
    for (let round = 0; round < REPEATS; round++) {
      const locks = new TabLocks();
      const gate = Promise.withResolvers<void>();
      const held = locks.run(1, () => gate.promise);
      let other = false;
      await Promise.race([locks.run(2, async () => { other = true; }), pause(50)]);
      if (!other) blockedOther++;
      gate.resolve();
      await held;
    }
    expect(blockedOther).toBe(0);
  });

  it('after a timed-out write no second change is let through before the tab is observed', () => {
    let leaked = 0;
    for (let round = 0; round < REPEATS; round++) {
      const fence = new WriteFence();
      fence.unknown(round);
      if (!fence.blocked(round)) leaked++;
      if (round % 2 === 0) fence.observed(round);
      if (round % 2 === 1 && !fence.blocked(round)) leaked++;
    }
    expect(leaked).toBe(0);
  });

  it('a failing operation never leaves a tab locked', async () => {
    const locks = new TabLocks();
    for (let round = 0; round < REPEATS; round++) {
      await locks.run(3, async () => { throw new Error('x'); }).catch(() => undefined);
      expect(locks.isBusy(3)).toBe(false);
    }
  });
});
