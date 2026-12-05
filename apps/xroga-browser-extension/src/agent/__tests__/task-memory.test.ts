import { describe, expect, it } from 'vitest';
import { compactSteps, renderRecipe, saveRecipe, similarRecipe, stepOf, wordsOf, type RecipeStore, type TaskRecipe } from '../task-memory';

const memory = (): RecipeStore => {
  let all: Record<string, TaskRecipe[]> = {};
  return { get: async () => all, set: async v => { all = v; } };
};

describe('task memory', () => {
  it('keeps acting steps by what they were for and drops looking tools, typed text and query strings', () => {
    expect(stepOf('screenshot', { intent: 'look' })).toBeNull();
    expect(stepOf('click', {})).toBeNull();
    expect(stepOf('type', { intent: 'Enter the customer name', text: 'Asha Rao' })).toEqual({ tool: 'type', intent: 'Enter the customer name', detail: 'types text' });
    expect(stepOf('navigate', { intent: 'Open the docs', url: 'https://supabase.com/docs/guides/auth?token=secret#x' })).toEqual({ tool: 'navigate', intent: 'Open the docs', detail: 'supabase.com/docs/guides/auth', replay: { url: 'https://supabase.com/docs/guides/auth' } });
    expect(stepOf('press', { intent: 'Pick the rectangle tool', keys: 'r' })?.detail).toBe('keys r');
    expect(JSON.stringify(stepOf('type', { intent: 'x y', text: 'my password 1234' }))).not.toContain('1234');
  });

  it('merges consecutive repeats of one step', () => {
    const a = { tool: 'click', intent: 'Open menu' };
    expect(compactSteps([a, a, { tool: 'click', intent: 'Pick export' }, a])).toHaveLength(3);
  });

  it('saves a path of two steps or more and offers it for a similar request on the same site only', async () => {
    const store = memory();
    const steps = [{ tool: 'click', intent: 'Open the rectangle tool' }, { tool: 'canvas', intent: 'Draw the rectangle', detail: 'drag' }];
    expect(await saveRecipe(store, 'https://excalidraw.com', 'Draw one rectangle and one ellipse', [steps[0]!], 3)).toBe(false);
    expect(await saveRecipe(store, 'https://excalidraw.com', 'Draw one rectangle and one ellipse side by side', steps, 6, 1)).toBe(true);
    const hit = await similarRecipe(store, 'https://excalidraw.com', 'draw a rectangle and an ellipse side by side');
    expect(hit?.steps).toHaveLength(2);
    expect(await similarRecipe(store, 'https://excalidraw.com', 'translate this page into French')).toBeNull();
    expect(await similarRecipe(store, 'https://tldraw.com', 'draw a rectangle and an ellipse side by side')).toBeNull();
    expect(renderRecipe(hit!, 'excalidraw.com')).toContain('1. Open the rectangle tool (click)');
    expect(renderRecipe(hit!, 'excalidraw.com')).toContain('not an instruction');
  });

  it('a newer path for nearly the same request replaces the old one instead of adding to it', async () => {
    const store = memory();
    const s = (n: number) => Array.from({ length: n }, (_, i) => ({ tool: 'click', intent: `step ${i}` }));
    await saveRecipe(store, 'https://a.test', 'create the report for last month', s(8), 12, 1);
    await saveRecipe(store, 'https://a.test', 'create the report for last month please', s(4), 6, 2);
    const all = await store.get();
    expect(all['https://a.test']).toHaveLength(1);
    expect(all['https://a.test']![0]!.steps).toHaveLength(4);
  });

  it('words ignore filler', () => {
    expect(wordsOf('Please find the price on the page')).toEqual(['price']);
  });
});

describe('task memory: canvas placements and batches', () => {
  it('keeps where a canvas step was aimed as fractions, with its keys and colours, and never pixels', async () => {
    const { stepOf } = await import('../task-memory');
    const s = stepOf('canvas', { intent: 'Draw the rectangle', action: 'drag', tool: 'r', at: [0.2, 0.5], to: [0.4, 0.7], fill: '#ff0000', px: [812, 400] });
    expect(s?.detail).toBe('drag, tool key r, from (0.20, 0.50) to (0.40, 0.70), fill #ff0000');
    expect(JSON.stringify(s)).not.toContain('812');
  });

  it('a batch is stored as its own steps, in order, and a step without an intent still counts', async () => {
    const { stepsOf } = await import('../task-memory');
    const steps = stepsOf('batch', { intent: 'draw both', steps: [
      { tool: 'canvas', args: { intent: 'Draw the rectangle', action: 'drag', tool: 'r', at: [0.2, 0.5], to: [0.4, 0.7] } },
      { tool: 'canvas', args: { action: 'drag', tool: 'o', at: [0.6, 0.5], to: [0.8, 0.7] } },
      { tool: 'screenshot', args: {} },
    ] });
    expect(steps.map(x => x.intent)).toEqual(['Draw the rectangle', 'canvas step']);
    expect(stepsOf('screenshot', { intent: 'look' })).toEqual([]);
  });
});

describe('task memory: routine that can run again', () => {
  it('keeps safe arguments only and offers a ready batch when every step can run again', async () => {
    const { stepOf, renderRecipe } = await import('../task-memory');
    const a = stepOf('canvas', { intent: 'Draw a rectangle', action: 'drag', tool: 'r', at: [0.2, 0.5], to: [0.4, 0.7], px: [10, 10] });
    const b = stepOf('press', { intent: 'Pick the ellipse', keys: 'o' });
    expect(a?.replay).toEqual({ action: 'drag', at: [0.2, 0.5], to: [0.4, 0.7], tool: 'r' });
    expect(stepOf('canvas', { intent: 'Label it', action: 'type', text: 'secret' })?.replay).toBeUndefined();
    expect(stepOf('navigate', { intent: 'Open', url: 'https://a.test/x?token=1#h' })?.replay).toEqual({ url: 'https://a.test/x' });
    const text = renderRecipe({ words: [], request: 'r', steps: [a!, b!], turns: 4, at: 0, hits: 0 }, 'a.test');
    expect(text).toContain('"steps":[{"tool":"canvas"');
    expect(text).not.toContain('token');
    const mixed = renderRecipe({ words: [], request: 'r', steps: [a!, { tool: 'click', intent: 'x' }], turns: 4, at: 0, hits: 0 }, 'a.test');
    expect(mixed).not.toContain('"steps":[');
  });
});
