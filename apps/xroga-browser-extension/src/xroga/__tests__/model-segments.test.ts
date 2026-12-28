import { beforeEach, describe, expect, it, vi } from 'vitest';
import { streamTurn } from '@src/llm';

const requests: Array<{ op: string; value: unknown }> = [];
let turnFails: unknown;
vi.mock('../bridge', () => ({
  contentApi: async () => undefined,
  workspaceRequest: vi.fn(async (op: string, value: unknown) => {
    requests.push({ op, value });
    if (op === 'start') return { runId: '11111111-1111-4111-8111-111111111111', turns: 0, maxTurns: 48, remainingMs: 2_400_000 };
    if (op === 'extend') return { maxTurns: 96, remainingMs: 4_800_000 };
    if (op === 'turn') {
      if (turnFails) throw turnFails;
      return { id: 'x', model: 'm', choice: { finish_reason: 'stop', message: { content: 'ok' } }, usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };
    }
    return {};
  }),
}));

import { startXrogaModelRun } from '../model';

beforeEach(() => {
  requests.length = 0;
  turnFails = undefined;
});

describe('a canonical run', () => {
  it('asks the server for its next segment and reports the turns and time granted; there is no client-side ceiling', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    expect(run.remainingTurns).toBe(48);
    expect(await run.extend()).toEqual({ turns: 48, remainingMs: 4_800_000 });
    // The server's own answer is not second-guessed by a fixed ceiling in the extension.
    expect(requests.some(r => r.op === 'extend')).toBe(true);
  });

  it('keeps going to very large allowances the server may one day grant', async () => {
    const bridge = await import('../bridge');
    (bridge.workspaceRequest as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => ({ runId: '11111111-1111-4111-8111-111111111111', turns: 100, maxTurns: 5_000, remainingMs: 90 * 3_600_000 }));
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0, '11111111-1111-4111-8111-111111111111');
    expect(run.remainingTurns).toBe(4_900);
    expect(run.remainingMs).toBe(90 * 3_600_000);
  });

  it('treats a refused entitlement as a clean, resumable stop: not an unverified request', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    turnFails = Object.assign(new Error('x'), { code: 'BROWSER_ALLOWANCE_EXHAUSTED' });
    const reply = await streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    expect(reply.error).toBeTruthy();
    expect(run.allowanceExhausted).toBe(true);
    expect(run.requestInterrupted).toBe(false);
  });

  it('treats a request over the server size cap as an overflow to compact, not as an unverified request, and gives the turn back', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    turnFails = Object.assign(new Error('x'), { code: 'BROWSER_CONTEXT_TOO_LARGE' });
    const reply = await streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    expect(reply.error).toBeTruthy();
    expect(run.requestInterrupted).toBe(false);
    // The next request after compaction reuses the same turn number: the server never counted the refused one.
    turnFails = undefined;
    await streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    const turns = requests.filter(r => r.op === 'turn').map(r => (r.value as { body: { turn: number } }).body.turn);
    expect(turns).toEqual([1, 1]);
  });

  it('does not cut the tool list to 32 behind the person\'s back: a refused list is reported, not silently shortened', async () => {
    const bridge = await import('../bridge');
    const send = bridge.workspaceRequest as unknown as ReturnType<typeof vi.fn>;
    const old = async (op: string, value: unknown) => {
      requests.push({ op, value });
      if (op === 'start') return { runId: '11111111-1111-4111-8111-111111111111', turns: 0, maxTurns: 48, remainingMs: 2_400_000 };
      if (op === 'turn') {
        if (((value as { body: { tools?: unknown[] } }).body.tools?.length ?? 0) > 32) throw Object.assign(new Error('x'), { code: 'BROWSER_REQUEST_INVALID', detail: { fields: ['tools:too_big'] } });
        return { id: 'x', model: 'm', choice: { finish_reason: 'stop', message: { content: 'ok' } }, usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };
      }
      return {};
    };
    const original = send.getMockImplementation();
    send.mockImplementation(old);
    try {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`tool_${i}`, { description: 'd', parameters: { type: 'object', properties: {} } }]));
    const ask = () => streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: many, signal: new AbortController().signal } as never);
    const reply = await ask();
    const sent = requests.filter(r => r.op === 'turn').map(r => r.value as { body: { turn: number; tools: unknown[] } });
    expect(sent.every(s => s.body.tools.length === 40)).toBe(true); // never shortened to 32
    expect(reply.error).toBeTruthy();
    } finally {
      send.mockImplementation(original as never);
    }
  });

  it('renews the segment before a request that would pass its end, even when the loop did not count that request (compaction summary)', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    const ask = () => streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    for (let i = 0; i < 48; i++) await ask();
    expect(requests.some(r => r.op === 'extend')).toBe(false);
    await ask();
    const ops = requests.map(r => r.op);
    expect(ops.slice(-2)).toEqual(['extend', 'turn']);
    const turns = requests.filter(r => r.op === 'turn').map(r => (r.value as { body: { turn: number } }).body.turn);
    expect(turns.at(-1)).toBe(49);
  });

  it('waits and asks again when the shared model gate is full (nothing was charged), instead of failing the task', async () => {
    vi.useFakeTimers();
    try {
      const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
      turnFails = Object.assign(new Error('busy'), { code: 'BROWSER_MODEL_BUSY' });
      const pending = streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
      await vi.advanceTimersByTimeAsync(2_500);
      turnFails = undefined;
      await vi.advanceTimersByTimeAsync(5_000);
      const reply = await pending;
      expect(reply.error).toBeFalsy();
      expect(run.requestInterrupted).toBe(false);
      const turns = requests.filter(r => r.op === 'turn').map(r => (r.value as { body: { turn: number } }).body.turn);
      expect(turns.length).toBeGreaterThanOrEqual(2);
      expect(new Set(turns).size).toBe(turns.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits and asks again under the SAME turn number when the run lease is still held (the server accepts only the next number)', async () => {
    vi.useFakeTimers();
    try {
      const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
      turnFails = Object.assign(new Error('busy'), { code: 'BROWSER_RUN_BUSY' });
      const pending = streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
      await vi.advanceTimersByTimeAsync(2_500);
      turnFails = undefined;
      await vi.advanceTimersByTimeAsync(5_000);
      const reply = await pending;
      expect(reply.error).toBeFalsy();
      expect(run.requestInterrupted).toBe(false);
      const turns = requests.filter(r => r.op === 'turn').map(r => (r.value as { body: { turn: number } }).body.turn);
      expect(turns.length).toBeGreaterThanOrEqual(2);
      expect(new Set(turns).size).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still treats any other failed model request as unverified and never retries it', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    turnFails = new Error('network');
    await streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    expect(run.requestInterrupted).toBe(true);
    expect(run.allowanceExhausted).toBe(false);
    expect(requests.filter(r => r.op === 'turn')).toHaveLength(1);
  });
});

describe('a model request that stalls', () => {
  it('is asked again under the next turn number (up to three times) instead of pausing the task', async () => {
    vi.useFakeTimers();
    try {
      const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
      turnFails = Object.assign(new Error('x'), { code: 'BROWSER_GATEWAY_UNAVAILABLE' });
      const pending = streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
      await vi.advanceTimersByTimeAsync(2_500);
      turnFails = undefined;
      await vi.advanceTimersByTimeAsync(5_000);
      const reply = await pending;
      expect(reply.error).toBeFalsy();
      expect(run.requestInterrupted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps asking through a gateway outage of any length (no stall ceiling) and ends only when the person stops it', async () => {
    vi.useFakeTimers();
    try {
      const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
      turnFails = Object.assign(new Error('x'), { code: 'BROWSER_GATEWAY_UNAVAILABLE' });
      const stop = new AbortController();
      let settled = false;
      const pending = streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: stop.signal } as never)
        .finally(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(settled).toBe(false);
      stop.abort(new Error('Stopped'));
      await vi.advanceTimersByTimeAsync(20_000);
      const reply = await pending;
      expect(reply.finish).toBe('aborted');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('turn renewal', () => {
  it('credits the agent loop with turns the model path already renewed on the server, so a long task is not stopped at "turn limit"', async () => {
    const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
    const ask = () => streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal: new AbortController().signal } as never);
    for (let i = 0; i < 49; i++) await ask(); // the 49th request renews the segment inside the model path
    expect(requests.filter(r => r.op === 'extend')).toHaveLength(1);
    // The loop reaches its own cap of 48 and asks: the server answers 96 again, which is 48 more turns than the loop was given.
    expect(await run.extend()).toEqual({ turns: 48, remainingMs: 4_800_000 });
    // A further ask with nothing new from the server is correctly zero.
    expect((await run.extend()).turns).toBe(0);
  });
});

describe('one request dropped by the loop', () => {
  const ask = (run: Awaited<ReturnType<typeof startXrogaModelRun>>, signal: AbortSignal) =>
    streamTurn({ chat: run.model.chat, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: {}, signal } as never);
  /** A server that counts like the real one: only the next number, counted when `counts` says the dropped request reached it. */
  const serve = async (counts: boolean) => {
    const bridge = await import('../bridge');
    const send = bridge.workspaceRequest as unknown as ReturnType<typeof vi.fn>;
    const original = send.getMockImplementation();
    let counted = 0;
    let hang = true;
    const sent: number[] = [];
    send.mockImplementation(async (op: string, value: unknown, signal: AbortSignal) => {
      if (op === 'start') return { runId: '11111111-1111-4111-8111-111111111111', turns: 0, maxTurns: 48, remainingMs: 2_400_000 };
      if (op === 'resume') return { turns: counted, maxTurns: 48 };
      const n = (value as { body: { turn: number } }).body.turn;
      sent.push(n);
      if (n !== counted + 1) throw Object.assign(new Error('x'), { code: 'BROWSER_TURN_REPLAY', status: 409 });
      if (hang) {
        hang = false;
        if (counts) counted++;
        await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      }
      counted++;
      return { id: 'x', model: 'm', choice: { finish_reason: 'stop', message: { content: 'ok' } }, usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };
    });
    return { sent, back: () => send.mockImplementation(original as never) };
  };
  for (const counts of [true, false])
    it(`really ends, does not hold up the next one, and the numbers stay right (${counts ? 'counted' : 'not counted'} by the server)`, async () => {
      const server = await serve(counts);
      try {
        const run = await startXrogaModelRun('goal', 'https://example.com', new AbortController().signal, 0);
        const drop = new AbortController();
        const first = ask(run, drop.signal);
        const waiting = new AbortController();
        await new Promise(r => setTimeout(r, 20));
        const never = ask(run, waiting.signal); // dropped while it waits its turn: it is never sent
        waiting.abort();
        const next = ask(run, new AbortController().signal);
        await new Promise(r => setTimeout(r, 20));
        drop.abort();
        expect((await first).finish).toBe('aborted');
        expect((await never).finish).toBe('aborted');
        const reply = await next;
        expect(reply.error).toBeFalsy();
        expect(reply.text).toBe('ok');
        expect(run.requestInterrupted).toBe(false);
        expect(server.sent).toEqual(counts ? [1, 2] : [1, 2, 1]);
      } finally {
        server.back();
      }
    });
});
