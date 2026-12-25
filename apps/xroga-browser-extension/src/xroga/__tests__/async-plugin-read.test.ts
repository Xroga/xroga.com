import { describe, expect, it, vi } from 'vitest';

type Call = { path: string; method: string; body?: unknown };
const calls: Call[] = [];
let script: (c: Call) => unknown;
vi.mock('../device', async importOriginal => ({
  ...(await importOriginal<typeof import('../device')>()),
  deviceRequest: vi.fn(async (_d: unknown, path: string, method: string, body?: unknown) => { const c = { path, method, body }; calls.push(c); return script(c); }),
}));
import { asyncPluginRead } from '../bridge';

const RUN = '33333333-3333-4333-8333-333333333333', OP = '44444444-4444-4444-8444-444444444444';
const device = {} as never;
const accept = (c: Call) => (c.method === 'POST' ? { operationId: OP, status: 'queued' } : undefined);

describe('connected-app read through the durable operation', () => {
  it('accepts, then collects the result however long it takes (no deadline of ours)', async () => {
    vi.useFakeTimers(); calls.length = 0; let polls = 0;
    script = c => accept(c) ?? (++polls < 400 ? { status: 'running' } : { status: 'succeeded', output: { receiptId: 'r1', result: 'x'.repeat(200_000) } });
    const p = asyncPluginRead(device, RUN, { slug: 'A', arguments: {} });
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000); // two hours of waiting on the app: far past 45 s, 85 s, 320 s and 20 min
    const out = await p as { receiptId: string; result: string };
    expect(out.receiptId).toBe('r1'); expect(out.result.length).toBe(200_000);
    vi.useRealTimers();
  });

  it('sends one stable request id, and the accept goes to the async route', async () => {
    calls.length = 0; script = c => accept(c) ?? { status: 'succeeded', output: { receiptId: 'r', result: 'ok' } };
    await asyncPluginRead(device, RUN, { slug: 'A', arguments: { n: 1 } });
    expect(calls[0].path).toBe(`/runs/${RUN}/plugin-read-async`);
    expect((calls[0].body as { requestId: string }).requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('a transient accept failure is retried with the SAME request id, so a read is never doubled', async () => {
    vi.useFakeTimers(); calls.length = 0; let n = 0;
    script = c => { if (c.method === 'POST') { if (++n === 1) throw Object.assign(new Error('x'), { status: 503 + 0 }); return { operationId: OP }; } return { status: 'succeeded', output: { receiptId: 'r', result: 'ok' } }; };
    // 503 means "older/non-durable server" and falls back; use 502 for a transient fault
    calls.length = 0; n = 0;
    script = c => { if (c.method === 'POST') { if (++n === 1) throw Object.assign(new Error('x'), { status: 502 }); return { operationId: OP }; } return { status: 'succeeded', output: { receiptId: 'r', result: 'ok' } }; };
    const p = asyncPluginRead(device, RUN, { slug: 'A', arguments: {} }); await vi.advanceTimersByTimeAsync(5_000); await p;
    const ids = calls.filter(c => c.method === 'POST').map(c => (c.body as { requestId: string }).requestId);
    expect(ids).toHaveLength(2); expect(ids[0]).toBe(ids[1]);
    vi.useRealTimers();
  });

  it('sleeps until the server\'s retry time instead of polling on a beat while an outage lasts', async () => {
    vi.useFakeTimers(); calls.length = 0; let polls = 0;
    const base = Date.now();
    script = c => accept(c) ?? (++polls === 1 ? { status: 'retry_scheduled', retryAt: new Date(base + 25_000).toISOString() } : { status: 'succeeded', output: { receiptId: 'r', result: 'ok' } });
    const p = asyncPluginRead(device, RUN, { slug: 'A', arguments: {} });
    await vi.advanceTimersByTimeAsync(24_000);
    expect(calls.filter(c => c.method === 'GET')).toHaveLength(1); // nothing asked during the wait
    await vi.advanceTimersByTimeAsync(2_000); await p;
    expect(calls.filter(c => c.method === 'GET')).toHaveLength(2);
    vi.useRealTimers();
  });

  it('a read that needs approval, or an older server, uses the synchronous route (undefined)', async () => {
    calls.length = 0; script = c => accept(c) ?? { status: 'failed', failureClass: 'denied' };
    expect(await asyncPluginRead(device, RUN, { slug: 'A', arguments: {} })).toBeUndefined();
    script = () => { throw Object.assign(new Error('x'), { status: 404 }); };
    expect(await asyncPluginRead(device, RUN, { slug: 'A', arguments: {} })).toBeUndefined();
  });

  it('a real failure is reported, and the person\'s stop ends the wait', async () => {
    script = c => accept(c) ?? { status: 'failed', failureClass: 'auth_expired' };
    await expect(asyncPluginRead(device, RUN, { slug: 'A', arguments: {} })).rejects.toThrow(/auth_expired/);
    const stop = new AbortController(); script = c => accept(c) ?? { status: 'running' };
    const p = asyncPluginRead(device, RUN, { slug: 'A', arguments: {} }, stop.signal); setTimeout(() => stop.abort(new Error('Stopped')), 50);
    await expect(p).rejects.toThrow(/Stopped/);
  });
});
