import { afterEach, expect, it, vi } from 'vitest';

const signals: Record<string, AbortSignal | undefined> = {};
vi.mock('../device', async importOriginal => ({
  ...(await importOriginal<typeof import('../device')>()),
  directConfigured: () => true,
  savedDevice: async () => ({ account: 'a', deviceId: 'd', deviceKey: 'k' }),
  // The answer never arrives: only the request's own signal can end it.
  deviceRequest: vi.fn((_d: unknown, path: string, _m: string, _b: unknown, signal?: AbortSignal) => {
    signals[path.split('/').pop()!] = signal;
    return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }),
}));
import { LOOKUP_LIMIT_MS, workspaceRequest } from '../bridge';

const runId = '33333333-3333-4333-8333-333333333333';
afterEach(() => vi.restoreAllMocks());

it('a public read or search whose answer is lost fails after its limit, and the person can still stop it earlier', async () => {
  const limit = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  const run = new AbortController();
  const lost = [workspaceRequest('public-get', { runId, body: {} }, run.signal), workspaceRequest('web-search', { runId, body: {} }, run.signal)].map(p => p.then(() => 'answered', () => 'failed'));
  await vi.waitFor(() => expect(Object.keys(signals)).toHaveLength(2));
  expect(timeout.mock.calls).toEqual([[LOOKUP_LIMIT_MS], [LOOKUP_LIMIT_MS]]);
  limit.abort(new Error('too long'));
  expect(await Promise.all(lost)).toEqual(['failed', 'failed']);
  expect(run.signal.aborted).toBe(false);
});

it('a model turn keeps no clock of ours', async () => {
  const run = new AbortController();
  const turn = workspaceRequest('turn', { runId, body: {} }, run.signal).catch(() => 'stopped');
  await vi.waitFor(() => expect(signals.turn).toBe(run.signal));
  run.abort();
  expect(await turn).toBe('stopped');
});
