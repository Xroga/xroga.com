import { describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('../../controller', () => ({ checkCancelled: vi.fn() }));

import { dispatchDrag, dispatchHover } from '../pointer';

type Sent = { method: string; params: Record<string, unknown> };

function fake(failAfterMoves = Infinity) {
  const sent: Sent[] = [];
  let moves = 0;
  const cdp = {
    on: () => () => undefined,
    send: vi.fn(async (_s: unknown, method: string, params: Record<string, unknown>) => {
      sent.push({ method, params });
      if (method === 'Input.dispatchMouseEvent' && params.type === 'mouseMoved' && params.buttons === 1 && ++moves > failAfterMoves) throw new Error('debugger detached');
      return {};
    }),
  };
  const tab = { actionSeq: 0 };
  const ctx = { attach: async () => ({ cdp }), tab: () => tab, tabId: null, session: { hooks: {} }, signal: undefined };
  return { ctx: ctx as never, sent, tab };
}

const mouse = (sent: Sent[]) => sent.filter(s => s.method === 'Input.dispatchMouseEvent').map(s => s.params);

describe('pointer stress', () => {
  it('sends 100 hovers to the exact points asked, no random offsets', async () => {
    const { ctx, sent } = fake();
    for (let i = 0; i < 100; i++) await dispatchHover(ctx, { x: i * 3, y: 500 - i });
    const moves = mouse(sent);
    expect(moves).toHaveLength(100);
    moves.forEach((m, i) => expect(m).toMatchObject({ type: 'mouseMoved', x: i * 3, y: 500 - i }));
  });

  it('runs 25 drags, each pressed once at the start, released once at the end, with the button held in between', async () => {
    const { ctx, sent } = fake();
    // On a simulated clock: with real waits the length depended on the PC's timer (8 ms took 22 ms on 2026-12-25) and passed the test's own time limit.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    try {
      const drags = (async () => { for (let i = 0; i < 25; i++) await dispatchDrag(ctx, { x: 100 + i, y: 100 }, { x: 300 + i, y: 260 }); })();
      await vi.runAllTimersAsync();
      await drags;
    } finally {
      vi.useRealTimers();
    }
    const m = mouse(sent);
    expect(m.filter(p => p.type === 'mousePressed')).toHaveLength(25);
    expect(m.filter(p => p.type === 'mouseReleased')).toHaveLength(25);
    const down = m.filter(p => p.type === 'mousePressed')[3]!;
    const up = m.filter(p => p.type === 'mouseReleased')[3]!;
    expect(down).toMatchObject({ x: 103, y: 100, buttons: 1 });
    expect(up).toMatchObject({ x: 303, y: 260, buttons: 0 });
    // between a press and its release every move reports the button held
    let held = false;
    for (const p of m) {
      if (p.type === 'mousePressed') held = true;
      else if (p.type === 'mouseReleased') held = false;
      else if (held) expect(p.buttons).toBe(1);
    }
  });

  it('releases the button when the debugger fails in the middle of a drag, and a following drag still works', async () => {
    const bad = fake(3);
    await expect(dispatchDrag(bad.ctx, { x: 10, y: 10 }, { x: 200, y: 200 })).rejects.toThrow('debugger detached');
    const m = mouse(bad.sent);
    expect(m.filter(p => p.type === 'mousePressed')).toHaveLength(1);
    expect(m.filter(p => p.type === 'mouseReleased')).toHaveLength(1);
    const ok = fake();
    await expect(dispatchDrag(ok.ctx, { x: 10, y: 10 }, { x: 200, y: 200 })).resolves.toMatchObject({ dispatched: true });
  });

  it('the drag path is straight and ends exactly on the target', async () => {
    const { ctx, sent } = fake();
    await dispatchDrag(ctx, { x: 0, y: 0 }, { x: 120, y: 60 });
    const held = mouse(sent).filter(p => p.type === 'mouseMoved' && p.buttons === 1);
    held.forEach(p => expect(p.y).toBeCloseTo((p.x as number) / 2, 5));
    expect(held[held.length - 1]).toMatchObject({ x: 120, y: 60 });
  });

  it('waits for the browser to report a drag only where one can start', async () => {
    const timed = async (native: boolean) => {
      const { ctx, sent } = fake();
      const { cdp } = await (ctx as unknown as { attach: () => Promise<{ cdp: { send: Mock<(s: unknown, method: string, params: Record<string, unknown>) => Promise<object>> } }> }).attach();
      const plain = cdp.send.getMockImplementation()!;
      cdp.send.mockImplementation(async (a: unknown, m: string, p: Record<string, unknown>) => (m === 'Runtime.evaluate' ? { result: { value: native } } : plain(a, m, p)));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
      try {
        const began = performance.now();
        let took = 0;
        const drag = dispatchDrag(ctx, { x: 0, y: 0 }, { x: 90, y: 90 }).then(() => { took = performance.now() - began; });
        await vi.runAllTimersAsync();
        await drag;
        expect(mouse(sent).filter(m => m.buttons === 1 && m.type === 'mouseMoved')).toHaveLength(12);
        return took;
      } finally { vi.useRealTimers(); }
    };
    const plain = await timed(false);
    expect(plain).toBeLessThan(200);
    expect(await timed(true)).toBeGreaterThan(plain + 200);
  });
});
