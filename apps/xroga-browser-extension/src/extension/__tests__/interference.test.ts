import { describe, expect, it, vi } from 'vitest';
import { personInput, takeDisturbed, WARN_EVERY_MS } from '../interference';

describe('the person touching a page a run works on', () => {
  it('warns once in a while and marks the tab to be looked at again', () => {
    vi.stubGlobal('chrome', { runtime: { getURL: (p: string) => p, getContexts: async () => [{}], sendMessage: async () => undefined, ContextType: { OFFSCREEN_DOCUMENT: 'o' } } });
    const now = Date.now();
    expect(personInput(7, [{ t: now, kind: 'mouse', x: 10, y: 10 }], true, now)).toEqual({ warn: true });
    expect(personInput(7, [{ t: now + 500, kind: 'wheel' }], true, now + 500)).toEqual({ warn: false });
    expect(personInput(7, [{ t: now + WARN_EVERY_MS, kind: 'key' }], true, now + WARN_EVERY_MS)).toEqual({ warn: true });
    expect(takeDisturbed(7)).toBe(true);
    expect(takeDisturbed(7)).toBe(false);
    vi.unstubAllGlobals();
  });
});
