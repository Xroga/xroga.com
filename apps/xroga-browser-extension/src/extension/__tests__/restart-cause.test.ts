import { afterEach, describe, expect, it, vi } from 'vitest';

/** A fresh worker: what session storage holds, and which start event Chrome fires. */
async function start(alive: boolean, fire?: 'onStartup' | 'onInstalled') {
  vi.resetModules();
  const heard: Record<string, () => void> = {};
  const set = vi.fn(async () => undefined);
  vi.stubGlobal('chrome', {
    runtime: {
      onStartup: { addListener: (fn: () => void) => (heard.onStartup = fn) },
      onInstalled: { addListener: (fn: () => void) => (heard.onInstalled = fn) },
    },
    storage: { session: { get: async () => (alive ? { xroga_alive: true } : {}), set } },
  });
  const { switchedOff } = await import('../restart-cause');
  if (fire) heard[fire]!();
  return { off: await switchedOff(0), set };
}

describe('why the worker started with a run unfinished', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes on by itself after Chrome only stopped and woke the worker', async () => {
    expect((await start(true)).off).toBe(false);
  });
  it('goes on by itself after the browser started again', async () => {
    expect((await start(false, 'onStartup')).off).toBe(false);
  });
  it('goes on by itself after an update or reload', async () => {
    expect((await start(false, 'onInstalled')).off).toBe(false);
  });
  it('asks first when the extension was switched off and on', async () => {
    const { off, set } = await start(false);
    expect(off).toBe(true);
    expect(set).toHaveBeenCalledWith({ xroga_alive: true });
  });
});
