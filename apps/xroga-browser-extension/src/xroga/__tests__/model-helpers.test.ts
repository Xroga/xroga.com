import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { streamTurn } from '@src/llm';

// A server that, like the real one, admits runs, takes each run's requests one at a time in number order, and answers after a while.
type Sent = { op: string; runId?: string; turn?: number; tools: boolean; status?: string };
const log: Sent[] = [];
const counted = new Map<string, number>();
let runs = 0;
let busyRuns = 0;
let peak = 0;
let limit: number | undefined = 13;
let admitFails = false;
let refuse: ((runId: string) => unknown) | undefined;
let answerMs = 20;

const completion = { id: 'x', model: 'm', choice: { finish_reason: 'stop', message: { content: 'ok' } }, usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };

vi.mock('../bridge', () => ({
  contentApi: async () => undefined,
  workspaceRequest: vi.fn(async (op: string, value: unknown, signal?: AbortSignal) => {
    const v = (value ?? {}) as { runId?: string; body?: { turn?: number; tools?: unknown[]; status?: string } };
    log.push({ op, runId: v.runId, turn: v.body?.turn, tools: !!v.body?.tools?.length, status: v.body?.status });
    if (op === 'start') {
      if (admitFails && runs > 0) throw Object.assign(new Error('x'), { code: 'BROWSER_ACCOUNT_NOT_ENABLED' });
      const runId = `0000000${runs++}-0000-4000-8000-000000000000`;
      return { runId, turns: 0, maxTurns: 96, remainingMs: 5_400_000, ...(limit ? { activeRunLimit: limit } : {}) };
    }
    if (op === 'turn') {
      const runId = v.runId!;
      if (v.body!.turn !== (counted.get(runId) ?? 0) + 1) throw Object.assign(new Error('x'), { code: 'BROWSER_TURN_REPLAY' });
      const refusal = refuse?.(runId);
      if (refusal) throw refusal;
      counted.set(runId, v.body!.turn!);
      peak = Math.max(peak, ++busyRuns);
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, answerMs);
          signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
        });
      } finally {
        busyRuns--;
      }
      return completion;
    }
    return {};
  }),
}));

import { SIDE_SEND_LIMIT_MS, startXrogaModelRun } from '../model';
import { HELPER_IDLE_MS } from '../helper-runs';

type Run = Awaited<ReturnType<typeof startXrogaModelRun>>;
const tools = { noop: { description: 'd', parameters: { type: 'object', properties: {} } } };
const turn = (run: Run) => streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'do it' }], tools, signal: new AbortController().signal } as never);
const side = (run: Run, signal = new AbortController().signal) => streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'is this a buyer?' }], signal } as never);
const of = (op: string) => log.filter(s => s.op === op);
const mainId = '00000000-0000-4000-8000-000000000000';

let stops: AbortController[] = [];
const begin = async () => {
  const stop = new AbortController();
  stops.push(stop);
  return startXrogaModelRun('hunt clients', 'https://example.com', stop.signal, 0);
};

beforeEach(() => {
  log.length = 0;
  counted.clear();
  runs = busyRuns = peak = 0;
  limit = 13;
  admitFails = false;
  refuse = undefined;
  answerMs = 20;
});
afterEach(() => {
  for (const s of stops.splice(0)) s.abort();
});

describe('side questions on helper runs', () => {
  it('go out at once, four at a time with the run\'s own line, while the run\'s turns stay its own', async () => {
    const run = await begin();
    await turn(run);
    const replies = await Promise.all(Array.from({ length: 8 }, () => side(run)));
    expect(replies.every(r => !r.error && r.text === 'ok')).toBe(true);
    expect(of('start')).toHaveLength(4);
    expect(peak).toBe(4);
    // Every run numbers its own turns from the start, with no gap.
    expect([...counted.values()].reduce((a, b) => a + b, 0)).toBe(9);
    expect(of('turn').filter(s => s.tools).every(s => s.runId === mainId)).toBe(true);
    expect(run.requestInterrupted).toBe(false);
  });

  it('open no helper for one question at a time, and keep the run\'s own line free once helpers are open', async () => {
    const run = await begin();
    await turn(run);
    for (let i = 0; i < 3; i++) await side(run);
    expect(of('start')).toHaveLength(1);
    await Promise.all([side(run), side(run)]);
    expect(of('start')).toHaveLength(2);
    log.length = 0;
    await side(run);
    expect(of('turn')[0]!.runId).not.toBe(mainId);
  });

  it('wait for the run\'s own first turn, and for a server that runs several at once', async () => {
    const fresh = await begin();
    await Promise.all([side(fresh), side(fresh), side(fresh)]);
    expect(of('start')).toHaveLength(1);
    log.length = 0;
    runs = 0;
    counted.clear();
    limit = undefined;
    const old = await begin();
    await turn(old);
    await Promise.all([side(old), side(old), side(old)]);
    expect(of('start')).toHaveLength(1);
    expect(peak).toBe(1);
  });

  it('go on the run\'s own line when a helper is not admitted, with nothing marked', async () => {
    const run = await begin();
    await turn(run);
    admitFails = true;
    const replies = await Promise.all([side(run), side(run), side(run)]);
    expect(replies.every(r => !r.error)).toBe(true);
    expect(run.requestInterrupted).toBe(false);
    expect(of('turn').every(s => s.runId === mainId)).toBe(true);
  });

  it('go on the run\'s own line when a helper is refused before anything is charged', async () => {
    const run = await begin();
    await turn(run);
    refuse = id => (id === mainId ? undefined : Object.assign(new Error('x'), { code: 'BROWSER_ALLOWANCE_EXHAUSTED' }));
    const replies = await Promise.all([side(run), side(run)]);
    expect(replies.every(r => !r.error)).toBe(true);
    expect(run.allowanceExhausted).toBe(false);
    expect(run.requestInterrupted).toBe(false);
  });

  it('a helper that fails after sending fails only that question: the run is not marked, and the helper is finished', async () => {
    const run = await begin();
    await turn(run);
    refuse = id => (id === mainId ? undefined : new Error('network'));
    const replies = await Promise.all([side(run), side(run)]);
    expect(replies.filter(r => r.error)).toHaveLength(1);
    expect(run.requestInterrupted).toBe(false);
    await vi.waitFor(() => expect(of('finish').map(s => [s.runId !== mainId, s.status])).toEqual([[true, 'cancelled']]));
  });

  it('are finished when the run stops', async () => {
    const run = await begin();
    await turn(run);
    await Promise.all([side(run), side(run), side(run)]);
    stops[0]!.abort();
    await vi.waitFor(() => expect(of('finish')).toHaveLength(2));
    expect(of('finish').every(s => s.runId !== mainId && s.status === 'cancelled')).toBe(true);
  });

  it('are finished after standing idle, and a question nobody answers ends without pausing the run', async () => {
    vi.useFakeTimers();
    try {
      const run = await begin();
      const first = turn(run);
      await vi.advanceTimersByTimeAsync(50);
      await first;
      const two = Promise.all([side(run), side(run)]);
      await vi.advanceTimersByTimeAsync(100);
      await two;
      await vi.advanceTimersByTimeAsync(HELPER_IDLE_MS + 100);
      expect(of('finish')).toHaveLength(1);
      answerMs = SIDE_SEND_LIMIT_MS * 10;
      const silent = side(run);
      await vi.advanceTimersByTimeAsync(SIDE_SEND_LIMIT_MS + 100);
      expect((await silent).error).toBeTruthy();
      expect(run.requestInterrupted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
