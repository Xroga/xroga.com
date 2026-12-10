import { describe, expect, it } from 'vitest';
import { staleReason } from '../shot-view';

describe('staleReason', () => {
  const then = { sx: 0, sy: 0, w: 1200, h: 800 };
  it('accepts an unchanged view, small drift, and no earlier screenshot', () => {
    expect(staleReason(then, { ...then })).toBe('');
    expect(staleReason(then, { ...then, sy: 2 })).toBe('');
    expect(staleReason(undefined, { sx: 50, sy: 50, w: 1, h: 1 })).toBe('');
  });
  it('names a scroll and a resize', () => {
    expect(staleReason(then, { ...then, sy: 400 })).toMatch(/scrolled from \(0, 0\) to \(0, 400\)/);
    expect(staleReason(then, { ...then, w: 900 })).toMatch(/window changed from 1200×800 to 900×800/);
  });
});
