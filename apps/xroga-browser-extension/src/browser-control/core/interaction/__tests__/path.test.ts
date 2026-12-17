import { describe, expect, it } from 'vitest';
import { dispatchPath } from '../pointer';
import type { ToolContext } from '../../controller';

function fakeCtx() {
  const events: Array<{ type: string; x: number; y: number; buttons: number }> = [];
  const ctx = {
    signal: undefined,
    tabId: null,
    session: { hooks: {} },
    tab: () => ({ actionSeq: 0 }),
    attach: async () => ({ cdp: { send: async (_t: unknown, method: string, p: { type: string; x: number; y: number; buttons: number }) => { if (method === 'Input.dispatchMouseEvent') events.push(p); } } }),
  } as unknown as ToolContext;
  return { ctx, events };
}

describe('dispatchPath', () => {
  it('presses once, moves through every point with the button held, releases once at the end', async () => {
    const { ctx, events } = fakeCtx();
    await dispatchPath(ctx, [{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 110, y: 90 }]);
    const types = events.map(e => e.type);
    expect(types.filter(t => t === 'mousePressed')).toHaveLength(1);
    expect(types.filter(t => t === 'mouseReleased')).toHaveLength(1);
    expect(types[types.length - 1]).toBe('mouseReleased');
    const moves = events.filter(e => e.type === 'mouseMoved' && e.buttons === 1);
    expect(moves.length).toBeGreaterThan(15);
    expect(events[events.length - 1]).toMatchObject({ x: 110, y: 90 });
    // The corner is visited: the stroke passes through the middle point, not straight from first to last.
    expect(moves.some(m => m.x === 110 && m.y === 10)).toBe(true);
  });
  it('does nothing for fewer than two points', async () => {
    const { ctx, events } = fakeCtx();
    await dispatchPath(ctx, [{ x: 1, y: 1 }]);
    expect(events).toHaveLength(0);
  });
});
