import { describe, expect, it } from 'vitest';
import { SPEED_CEILING_TOKENS, contextThreshold } from '../elision';
import type { ModelProfile } from '@src/llm';

const profile = (contextWindow: number) => ({ contextWindow, maxOutput: 128_000 }) as unknown as ModelProfile;

describe('compaction starts early on a very large window', () => {
  it('a one-million window compacts at the speed ceiling, not at 80 percent', () => {
    expect(contextThreshold(profile(1_000_000), 1_000_000)).toBe(SPEED_CEILING_TOKENS);
  });
  it('ordinary windows keep their share', () => {
    expect(contextThreshold(profile(128_000), 128_000)).toBeLessThan(SPEED_CEILING_TOKENS);
    expect(contextThreshold(profile(200_000), 200_000)).toBeLessThanOrEqual(160_000);
  });
});
