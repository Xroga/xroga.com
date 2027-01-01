import { beforeEach, describe, expect, it, vi } from 'vitest';

const runs: Array<{ status: string }> = [];
vi.mock('@src/store/conversations', () => ({ listRuns: async () => runs }));
let disk = 0;
vi.mock('../check', () => ({ readInstalledBuild: async () => disk }));

const store: Record<string, unknown> = {};
let panels: unknown[] = [];
let installType = 'development';
const reload = vi.fn();
let connected: ((port: unknown) => void) | undefined;
vi.stubGlobal('chrome', {
  management: { getSelf: async () => ({ installType }) },
  storage: { session: { get: async (k: string) => ({ [k]: store[k] }), set: async (v: object) => void Object.assign(store, v) } },
  runtime: { getContexts: async () => panels, reload, onConnect: { addListener: (f: (port: unknown) => void) => void (connected = f) } },
});

const { reloadIfNewer, watchForNewBuild } = await import('../self-reload');

describe('a newer build on disk', () => {
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    runs.length = 0;
    panels = [];
    installType = 'development';
    disk = 100;
    reload.mockClear();
  });

  it('loads itself once no task is at work and no panel is open', async () => {
    await reloadIfNewer();
    disk = 200;
    runs.push({ status: 'running' });
    expect(await reloadIfNewer()).toBe(false);
    runs.length = 0;
    panels = [{}];
    expect(await reloadIfNewer()).toBe(false);
    panels = [];
    expect(await reloadIfNewer()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('leaves a store install and an unchanged folder alone', async () => {
    await reloadIfNewer();
    expect(await reloadIfNewer()).toBe(false);
    installType = 'normal';
    disk = 200;
    expect(await reloadIfNewer()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('loads a waiting build soon after the panel closes', async () => {
    vi.useFakeTimers();
    await reloadIfNewer();
    disk = 200;
    panels = [{}];
    watchForNewBuild();
    let closed = () => {};
    connected!({ onDisconnect: { addListener: (f: () => void) => void (closed = f) } });
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).not.toHaveBeenCalled();
    panels = [];
    closed();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
