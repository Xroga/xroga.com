import { describe, expect, it } from 'vitest';
import { WaitArgsSchema } from '../../../protocol/schemas';

describe('wait with screenshot', () => {
  it('accepts screenshot with a condition or on its own', () => {
    expect(WaitArgsSchema.safeParse({ networkIdle: true, look: true }).success).toBe(true);
    expect(WaitArgsSchema.safeParse({ look: true }).success).toBe(true);
    expect(WaitArgsSchema.safeParse({ look: 'yes' }).success).toBe(false);
  });
});
