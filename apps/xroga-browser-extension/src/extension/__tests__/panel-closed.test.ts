import { afterEach, describe, expect, it, vi } from 'vitest';
import { pauseIfClosed } from '../panel-closed';

const chromeWith = (panels: unknown[], tabExists = true) => vi.stubGlobal('chrome', {
  runtime: { getContexts: async () => panels },
  tabs: { get: async () => (tabExists ? { id: 1 } : Promise.reject(new Error('No tab'))) },
});

describe('closing the panel', () => {
  afterEach(() => vi.unstubAllGlobals());
  const run = async (panels: unknown[], tabExists = true) => {
    chromeWith(panels, tabExists);
    const panelClosed = vi.fn(async () => undefined);
    await pauseIfClosed({ panelClosed }, { tabId: 1 }, 0);
    return panelClosed.mock.calls.length;
  };
  it('pauses the tasks when no panel is left', async () => {
    expect(await run([])).toBe(1);
  });
  it('leaves them running while a panel is still open (reload, another tab)', async () => {
    expect(await run([{}])).toBe(0);
  });
  it('leaves them running when the panel went away with its tab', async () => {
    expect(await run([], false)).toBe(0);
  });
});
