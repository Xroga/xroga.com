import { describe, expect, it } from 'vitest';
import { controlsFor, recordKey, renderControls, stateOf, type AppControl, type MemoryStore } from '../app-memory';

const memory = (): MemoryStore => {
  let all: Record<string, AppControl[]> = {};
  return { get: async () => JSON.parse(JSON.stringify(all)), set: async v => { all = JSON.parse(JSON.stringify(v)); } };
};
const key = (over: Partial<{ name: string; keys: string; changed: boolean }> = {}) => ({ name: 'Rectangle tool', keys: 'F6', changed: true, vw: 0, vh: 0, ...over });

describe('app shortcut memory', () => {
  it('remembers a key that changed the picture and verifies it on the second success', async () => {
    const s = memory();
    await recordKey(s, 'https://a.example', key());
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('discovered');
    await recordKey(s, 'https://a.example', key());
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('verified');
  });
  it('remembers nothing for a key that changed nothing, and asks for revalidation after failures', async () => {
    const s = memory();
    await recordKey(s, 'https://a.example', key({ changed: false }));
    expect(await controlsFor(s, 'https://a.example')).toEqual([]);
    await recordKey(s, 'https://a.example', key());
    await recordKey(s, 'https://a.example', key({ changed: false }));
    expect(stateOf((await controlsFor(s, 'https://a.example'))[0]!)).toBe('needs revalidation');
  });
  it('keeps the same keys for different jobs apart and renders them as "press X"', async () => {
    const s = memory();
    await recordKey(s, 'https://a.example', key());
    await recordKey(s, 'https://a.example', key({ name: 'Text tool', keys: 'F8' }));
    const text = renderControls(await controlsFor(s, 'https://a.example'));
    expect(text).toContain('rectangle tool: press F6');
    expect(text).toContain('text tool: press F8');
  });
  it('ignores empty names, keys and origins', async () => {
    const s = memory();
    await recordKey(s, '', key());
    await recordKey(s, 'https://a.example', key({ keys: '  ' }));
    await recordKey(s, 'https://a.example', key({ name: '' }));
    expect(await controlsFor(s, 'https://a.example')).toEqual([]);
  });
});
