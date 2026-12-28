import { afterEach, describe, expect, it, vi } from 'vitest';

// The provider sometimes takes many times the usual to answer one batch; the same request is sent again and the first answer is used.
const calls: AbortSignal[] = [];
vi.mock('@src/llm', async original => {
  const real = await original<typeof import('@src/llm')>();
  return {
    ...real,
    streamTurn: vi.fn(async (req: { signal: AbortSignal }) => {
      calls.push(req.signal);
      if (calls.length === 1) {
        // The first request never answers until it is stopped.
        await new Promise<void>(resolve => req.signal.addEventListener('abort', () => resolve(), { once: true }));
        return { text: '', error: { kind: 'aborted', message: 'stopped' }, toolCalls: [] };
      }
      return { text: '1|90|asks_for_service|wants a site', toolCalls: [], finish: 'stop' };
    }),
  };
});

describe('a slow judging request', () => {
  afterEach(() => vi.useRealTimers());

  it('is asked again, the answer that comes first is used and the slow one is stopped', async () => {
    vi.useFakeTimers();
    const { judgeIntent } = await import('../intent-judge');
    const model = { ref: { providerId: 'p', model: 'm' }, chat: {}, profile: { reasoning: 'optional', maxOutput: 8192, contextWindow: 128_000 }, reasoning: 'none' } as never;
    const out = judgeIntent(model, 'websites', [{ source: 'hackernews', title: 'Need a site', text: 'budget 2k' }]);
    await vi.advanceTimersByTimeAsync(13_000);
    expect(await out).toEqual([{ intent: 90, kind: 'asks_for_service', reason: 'wants a site' }]);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.aborted).toBe(true);
  });
});
