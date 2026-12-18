import { describe, expect, it } from 'vitest';
import { AdaptiveCapacity, hardwareCeiling } from '../capacity';

describe('adaptive capacity', () => {
  const big = () => ({ cores: 16, memoryGb: 8 });
  it('starts from the hardware, not a constant, and the ceiling follows the machine', () => {
    expect(hardwareCeiling({ cores: 16, memoryGb: 8 })).toBe(64);
    expect(hardwareCeiling({ cores: 2, memoryGb: 2 })).toBe(8);
    expect(new AdaptiveCapacity(big).limit()).toBe(16);
    expect(new AdaptiveCapacity(() => ({ cores: 2, memoryGb: 2 })).limit()).toBe(3);
  });
  it('grows one step per clean finish up to the measured ceiling and no further', () => {
    const c = new AdaptiveCapacity(big, 60);
    for (let i = 0; i < 20; i++) c.success();
    expect(c.limit()).toBe(64);
  });
  it('halves on pressure, never below one, and recovers', () => {
    const c = new AdaptiveCapacity(big, 16);
    c.pressure(); expect(c.limit()).toBe(8);
    c.pressure(); c.pressure(); c.pressure(); c.pressure(); c.pressure();
    expect(c.limit()).toBe(1);
    for (let i = 0; i < 10; i++) c.success();
    expect(c.limit()).toBe(11);
  });
  it('shrinks at once when the machine reports less memory', () => {
    let h = { cores: 16, memoryGb: 8 };
    const c = new AdaptiveCapacity(() => h, 50);
    expect(c.limit()).toBe(50);
    h = { cores: 4, memoryGb: 1 };
    expect(c.limit()).toBe(8);
  });
});
