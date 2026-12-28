import { describe, expect, it } from 'vitest';
import { firstWaits, noteFirstWait } from '../first-waits';
import { firstWordLimit } from '../loop';

describe('how long a turn may take to begin', () => {
  it('waits for three turns before judging, then follows what is usual for this model', () => {
    expect(firstWordLimit([5_000, 5_000])).toBeUndefined();
    expect(firstWordLimit([2_000, 5_000, 6_000])).toBe(25_000);
    expect(firstWordLimit([30_000, 40_000, 50_000])).toBe(120_000);
  });

  it('is remembered per model from one task to the next, the latest twenty only', () => {
    for (let i = 0; i < 25; i++) noteFirstWait('a', 1_000 + i);
    noteFirstWait('b', 40_000);
    expect(firstWaits('a')).toHaveLength(20);
    expect(firstWaits('a').at(-1)).toBe(1_024);
    expect(firstWordLimit(firstWaits('a'))).toBe(25_000);
    expect(firstWordLimit(firstWaits('b'))).toBeUndefined();
  });
});
