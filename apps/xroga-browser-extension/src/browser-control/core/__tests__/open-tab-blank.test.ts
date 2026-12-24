import { describe, expect, it } from 'vitest';
import { LayerError } from '../../protocol/errors';
import { SAFE_URL } from '../navigation-guard';
import type { ToolContext } from '../controller';
import { openTab } from '../tools/navigate';

/** A tab the debugger could not drive: `loaded` is where Chrome's own load of the address ends. */
function blankTab(failure: Error, loaded: string) {
  const did: string[] = [];
  let url = SAFE_URL;
  const tabs = {
    open: async () => ({ tabId: 7 }),
    get: async () => ({ tabId: 7, url, title: '' }),
    list: async () => [{ tabId: 7, url, title: '' }],
    load: async (_id: number, to: string) => { did.push(`load ${to}`); url = loaded; },
    close: async () => void did.push('close'),
  };
  const ctx = {
    controller: { host: { tabs }, tabState: () => ({ tabId: 7 }), attach: () => Promise.reject(failure) },
    session: {
      urlPolicy: { allow: [], deny: ['denied.test'] },
      activeTabId: 7, tabIds: () => [7], shouldReveal: async () => false, shareTab: () => undefined,
      unshareTab: async () => void did.push('unshare'),
    },
  } as unknown as ToolContext;
  return { did, ctx };
}

describe('a tab that stays blank', () => {
  it('is closed when the page never comes, and the real error is kept', async () => {
    const { did, ctx } = blankTab(new Error('Debugger is not attached'), SAFE_URL);
    await expect(openTab(ctx, { url: 'https://xroga.com/yourSpace' } as never)).rejects.toThrow('Debugger is not attached');
    expect(did).toEqual(['load https://xroga.com/yourSpace', 'close', 'unshare']);
  });

  it('is closed when Chrome ended on an address that is not allowed', async () => {
    const { did, ctx } = blankTab(new Error('Debugger is not attached'), 'https://denied.test/');
    await expect(openTab(ctx, { url: 'https://ok.test/' } as never)).rejects.toThrow();
    expect(did).toContain('close');
  });

  it('is not loaded a second time when the address was refused', async () => {
    const { did, ctx } = blankTab(new LayerError('URL_NOT_ALLOWED', 'no'), 'https://ok.test/');
    await expect(openTab(ctx, { url: 'https://ok.test/' } as never)).rejects.toThrow('no');
    expect(did).toEqual(['close', 'unshare']);
  });
});
