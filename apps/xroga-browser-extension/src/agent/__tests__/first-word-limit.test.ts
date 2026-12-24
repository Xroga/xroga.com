import { describe, expect, it } from 'vitest';
import { firstWordLimit } from '../loop';

describe('how long a turn may take to begin', () => {
  it('waits for three turns before judging, then follows what is usual for this model', () => {
    expect(firstWordLimit([5_000, 5_000])).toBeUndefined();
    expect(firstWordLimit([2_000, 5_000, 6_000])).toBe(25_000);
    expect(firstWordLimit([30_000, 40_000, 50_000])).toBe(200_000);
  });
});
