// A folder loaded unpacked gets a new build by its files being replaced on disk; Chrome keeps running the old one until Reload. This sees the newer
// build.json and reloads by itself once nothing would be cut off: no task at work and no panel open. With the panel open it offers the button there.
import { listRuns } from '@src/store/conversations';
import { readInstalledBuild } from './check';

/** The build that is running, kept for the life of this load: session storage is emptied by a reload. */
export const LOADED_KEY = 'xroga.build.loaded';
/** A newer build waits on disk; the panel shows it. */
export const READY_KEY = 'xroga.build.ready';
const ALARM = 'xroga-self-reload';

export async function reloadIfNewer(): Promise<boolean> {
  const self = await chrome.management?.getSelf?.().catch(() => undefined);
  if (self?.installType !== 'development') return false;
  const onDisk = await readInstalledBuild();
  if (!onDisk) return false;
  const loaded = (await chrome.storage.session.get(LOADED_KEY))[LOADED_KEY] as number | undefined;
  if (!loaded) {
    await chrome.storage.session.set({ [LOADED_KEY]: onDisk });
    return false;
  }
  if (onDisk <= loaded) return false;
  await chrome.storage.session.set({ [READY_KEY]: onDisk });
  if ((await listRuns()).some(run => run.status === 'running' || run.status === 'awaiting_user')) return false;
  const panels = await chrome.runtime.getContexts?.({ contextTypes: ['SIDE_PANEL' as chrome.runtime.ContextType] }).catch(() => undefined);
  if (!panels || panels.length) return false;
  chrome.runtime.reload();
  return true;
}

export function watchForNewBuild(): void {
  void reloadIfNewer().catch(() => undefined);
  // The panel closing is what usually frees a waiting build: look then, and not only at the next alarm. The short wait
  // is for Chrome to stop counting the closed panel.
  chrome.runtime.onConnect?.addListener(port => {
    port.onDisconnect.addListener(() => {
      setTimeout(() => void reloadIfNewer().catch(() => undefined), 1_500);
    });
  });
  chrome.alarms?.create(ALARM, { periodInMinutes: 0.5 });
  chrome.alarms?.onAlarm.addListener(alarm => {
    if (alarm.name === ALARM) void reloadIfNewer().catch(() => undefined);
  });
}
