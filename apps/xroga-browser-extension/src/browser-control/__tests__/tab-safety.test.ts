import { describe, expect, it } from 'vitest';
import { TabLocks, WriteFence } from '../core/lock';

const later = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// The review kit's scenarios, run against this extension's own lock and fence.
describe('per-tab lock', () => {
  it('two independent tabs progress at the same time', async () => {
    const locks = new TabLocks();
    const trace: string[] = [];
    const gate = Promise.withResolvers<void>();
    const a = locks.run(1, async () => { trace.push('a-start'); await gate.promise; trace.push('a-end'); });
    await locks.run(2, async () => { trace.push('b'); });
    expect(trace).toEqual(['a-start', 'b']);
    gate.resolve();
    await a;
  });
  it('operations on one tab keep their order, and a failure releases the lock', async () => {
    const locks = new TabLocks();
    const trace: number[] = [];
    const first = locks.run(1, async () => { await later(20); trace.push(1); throw new Error('boom'); });
    const second = locks.run(1, async () => { trace.push(2); });
    await expect(first).rejects.toThrow('boom');
    await second;
    expect(trace).toEqual([1, 2]);
    expect(locks.isBusy(1)).toBe(false);
  });
  it('a later write waits for an earlier one that is still running (no overlap)', async () => {
    const locks = new TabLocks();
    let running = 0;
    let overlap = false;
    const op = () => locks.run(7, async () => { running++; overlap ||= running > 1; await later(5); running--; });
    await Promise.all([op(), op(), op(), op()]);
    expect(overlap).toBe(false);
  });
});

describe('write fence', () => {
  it('blocks the next change on a tab whose last write timed out, until the tab is observed', () => {
    const fence = new WriteFence();
    expect(fence.blocked(5)).toBe(false);
    fence.unknown(5);
    expect(fence.blocked(5)).toBe(true);
    expect(fence.blocked(6)).toBe(false);
    fence.observed(5);
    expect(fence.blocked(5)).toBe(false);
  });
  it('a closed tab leaves nothing behind', () => {
    const fence = new WriteFence();
    fence.unknown(9);
    fence.forget(9);
    expect(fence.blocked(9)).toBe(false);
  });
});
