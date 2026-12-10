import { describe, expect, it } from 'vitest';
import { controlsFor, recordControl, renderControls, stateOf, type AppControl, type MemoryStore } from '../app-memory';

const memory = (): MemoryStore => {
  let all: Record<string, AppControl[]> = {};
  return { get: async () => JSON.parse(JSON.stringify(all)), set: async v => { all = JSON.parse(JSON.stringify(v)); } };
};
const press = (over: Partial<{ name: string; fx: number; fy: number; changed: boolean }> = {}) => ({ name: 'Polygon tool', fx: 0.02, fy: 0.4, changed: true, vw: 1400, vh: 800, ...over });

describe('app control memory', () => {
  it('discovers a control on the first change and verifies it on the second', async () => {
    const s = memory();
    await recordControl(s, 'https://a.example', press());
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('discovered');
    await recordControl(s, 'https://a.example', press({ fx: 0.0205 }));
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('verified');
  });
  it('remembers nothing for a press that changed nothing, and asks for revalidation after failures', async () => {
    const s = memory();
    await recordControl(s, 'https://a.example', press({ changed: false }));
    expect(await controlsFor(s, 'https://a.example')).toEqual([]);
    await recordControl(s, 'https://a.example', press());
    await recordControl(s, 'https://a.example', press({ changed: false }));
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('needs revalidation');
  });
  it('replaces a control that moved and flags a different window size', async () => {
    const s = memory();
    await recordControl(s, 'https://a.example', press());
    await recordControl(s, 'https://a.example', press({ fx: 0.5, fy: 0.5 }));
    const list = await controlsFor(s, 'https://a.example');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ fx: 0.5, fy: 0.5 });
    expect(stateOf(list[0]!, { w: 900, h: 700 })).toBe('needs revalidation');
    expect(renderControls(list, { w: 1400, h: 800 })).toContain('polygon tool: at [0.500, 0.500] (discovered)');
  });
  it('keeps apps apart and ignores unusable input', async () => {
    const s = memory();
    await recordControl(s, 'https://a.example', press());
    await recordControl(s, 'https://b.example', press({ name: '   ' }));
    await recordControl(s, 'https://b.example', press({ fx: 3 }));
    expect(await controlsFor(s, 'https://b.example')).toEqual([]);
    expect(renderControls([])).toBe('');
  });
});
