import { afterEach, describe, expect, it, vi } from 'vitest';

let device: { ready: boolean; saved: boolean; verified: boolean; configured: boolean } = { ready: false, saved: false, verified: false, configured: true };
vi.mock('../device', async importOriginal => ({
  ...(await importOriginal<typeof import('../device')>()),
  directConfigured: () => device.configured,
  directReady: () => device.ready,
  savedDevice: async () => (device.saved ? ({ account: 'a' } as never) : undefined),
  verifyDevice: async () => device.verified,
}));

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function ask() {
  let external: (m: unknown, s: unknown, r: (v: unknown) => void) => unknown = () => undefined;
  const id = 'a'.repeat(32);
  vi.stubGlobal('chrome', {
    tabs: { onRemoved: { addListener: vi.fn() }, get: vi.fn(), query: vi.fn().mockResolvedValue([]) },
    storage: { session: { get: vi.fn().mockResolvedValue({}), set: vi.fn() }, local: { get: vi.fn().mockResolvedValue({}), set: vi.fn() } },
    runtime: { id, onMessage: { addListener: vi.fn() }, onConnectExternal: { addListener: vi.fn() },
      onMessageExternal: { addListener: (fn: typeof external) => { external = fn; } } },
  });
  const { listenForWorkspace } = await import('../bridge');
  const noop = async () => {};
  listenForWorkspace(noop, noop, noop, noop, noop);
  const sender = { origin: 'https://xroga.com', url: 'https://xroga.com/workspace', frameId: 0, tab: { id: 5 } };
  return new Promise<{ paired: boolean; installed: boolean }>(resolve => { expect(external({ type: 'xroga.browser.status.v1' }, sender, resolve as never)).toBe(true); });
}

describe('the Workspace status answer when the page port is gone (worker restarted or page frozen)', () => {
  it('a signed-in device with a live session answers connected, so no second sign-in is needed', async () => {
    device = { ready: true, saved: true, verified: true, configured: true };
    expect(await ask()).toMatchObject({ installed: true, paired: true });
  });
  it('after a worker restart (memory cold) a saved device that the server still accepts answers connected', async () => {
    device = { ready: false, saved: true, verified: true, configured: true };
    expect((await ask()).paired).toBe(true);
  });
  it('an expired or revoked sign-in answers not connected, never a false "connected"', async () => {
    device = { ready: false, saved: true, verified: false, configured: true };
    expect((await ask()).paired).toBe(false);
  });
  it('no saved sign-in at all answers not connected', async () => {
    device = { ready: false, saved: false, verified: true, configured: true };
    expect((await ask()).paired).toBe(false);
  });
  it('a build without the direct API answers not connected', async () => {
    device = { ready: true, saved: true, verified: true, configured: false };
    expect((await ask()).paired).toBe(false);
  });
  it('repeated asks are stable', async () => {
    device = { ready: true, saved: true, verified: true, configured: true };
    expect(await ask()).toMatchObject({ paired: true }); expect(await ask()).toMatchObject({ paired: true });
  });
});
