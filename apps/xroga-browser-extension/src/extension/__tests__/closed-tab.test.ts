import { describe, expect, it, vi } from 'vitest';

describe('a tab that closed under the extension', () => {
  it('silences only closed-tab rejections', async () => {
    const listeners: ((event: unknown) => void)[] = [];
    vi.stubGlobal('addEventListener', (_: string, fn: (event: unknown) => void) => listeners.push(fn));
    const { isClosedTabError } = await import('../closed-tab');
    const reject = (reason: unknown) => {
      const preventDefault = vi.fn();
      listeners[0]!({ reason, preventDefault });
      return preventDefault.mock.calls.length;
    };
    expect(reject(new Error('No tab with given id 756743549.'))).toBe(1);
    expect(reject(new Error('No tab with id: 12.'))).toBe(1);
    expect(reject(new Error('Debugger is not attached to the tab with id: 12.'))).toBe(1);
    expect(reject(new Error('Cannot read properties of undefined'))).toBe(0);
    expect(isClosedTabError(undefined)).toBe(false);
    vi.unstubAllGlobals();
  });
});
