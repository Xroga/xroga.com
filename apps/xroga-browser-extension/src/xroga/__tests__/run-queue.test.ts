import { describe, expect, it } from 'vitest';
import { inRunQueue } from '../run-queue';

const gate = () => { let open!: () => void; const p = new Promise<void>(r => { open = r; }); return { p, open }; };

describe('requests of one run go one at a time', () => {
  it('holds the second request of a run until the first has ended, in order', async () => {
    const log: string[] = [];
    const g = gate();
    const a = inRunQueue('r1', undefined, async () => { log.push('a start'); await g.p; log.push('a end'); });
    const b = inRunQueue('r1', undefined, async () => { log.push('b start'); });
    await new Promise(r => setTimeout(r, 20));
    expect(log).toEqual(['a start']);
    g.open();
    await Promise.all([a, b]);
    expect(log).toEqual(['a start', 'a end', 'b start']);
  });

  it('does not hold up another run', async () => {
    const g = gate();
    void inRunQueue('r2', undefined, () => g.p);
    expect(await inRunQueue('r3', undefined, async () => 'free')).toBe('free');
    g.open();
  });

  it('carries on after a request failed, and lets an aborted waiter leave at once', async () => {
    await expect(inRunQueue('r4', undefined, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await inRunQueue('r4', undefined, async () => 'next')).toBe('next');
    const g = gate();
    void inRunQueue('r5', undefined, () => g.p);
    const ctl = new AbortController();
    const waiting = inRunQueue('r5', ctl.signal, async () => 'never');
    ctl.abort(new Error('Stopped'));
    await expect(waiting).rejects.toThrow('Stopped');
    g.open();
  });
});
