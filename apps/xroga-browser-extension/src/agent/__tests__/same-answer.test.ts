import { describe, expect, it } from 'vitest';
import { sameAnswer } from '../loop';

describe('the final answer is not shown twice', () => {
  it('treats the same words with other spacing or case as the same answer', () => {
    expect(sameAnswer('RLS is **great**.\n\nSource: docs', 'rls is **great**. Source:  docs')).toBe(true);
  });
  it('keeps a done summary that differs from what was said, and never matches nothing', () => {
    expect(sameAnswer('Total is 4,200', 'I will read the page')).toBe(false);
    expect(sameAnswer('', '')).toBe(false);
  });
});
