import { afterEach, describe, expect, it, vi } from 'vitest';

/** A fresh worker with what session storage holds. */
async function start(alive: boolean) {
  vi.resetModules();
  const set = vi.fn(async () => undefined);
  vi.stubGlobal('chrome', { storage: { session: { get: async () => (alive ? { xroga_alive: true } : {}), set } } });
  const { switchedOff } = await import('../restart-cause');
  return { off: await switchedOff(), set };
}

describe('why the worker started with a run unfinished', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes on by itself after Chrome only stopped and woke the worker', async () => {
    expect((await start(true)).off).toBe(false);
  });
  it('waits for the person after a browser start, an update, a reload or a switch off and on', async () => {
    const { off, set } = await start(false);
    expect(off).toBe(true);
    expect(set).toHaveBeenCalledWith({ xroga_alive: true });
  });
});
