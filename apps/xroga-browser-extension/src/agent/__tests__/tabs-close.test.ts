import { describe, expect, it, vi } from 'vitest';
import { runBrowserData } from '../browser-data';
import { toolsForRun } from '../tools';
import { productTools } from '../../extension/product-tools';
import { startingTools } from '../tool-selection';

describe('closing many tabs at once', () => {
  it('closes the named tabs and keeps the pinned one, the one in front and extension pages', async () => {
    const remove = vi.fn(async () => undefined);
    const api = { tabs: { query: async () => [
      { id: 1, url: 'https://a.test', pinned: true }, { id: 2, url: 'https://b.test', active: true },
      { id: 3, url: 'chrome-extension://x/p.html' }, { id: 4, url: 'https://c.test' }, { id: 5, url: 'https://d.test' },
    ], remove } };
    const r = await runBrowserData({ action: 'tabs_close', tabIds: [1, 2, 3, 4, 5, 9] }, api as never);
    expect(remove).toHaveBeenCalledWith([4, 5]);
    expect(r.text).toContain('closed 2 tabs; 3 kept');
    expect(r.text).toContain('1 were already gone');
  });
  it('is offered from the first reply when closing tabs is asked for', () => {
    const all = toolsForRun({ vision: true, agentTools: productTools({ server: true }) });
    expect(startingTools(all, 'close all these tabs').tools.map(t => t.name)).toContain('browser_data');
    expect(startingTools(all, 'ऊपर के सारे टैब्स बंद करो').tools.map(t => t.name)).toContain('browser_data');
  });
});
