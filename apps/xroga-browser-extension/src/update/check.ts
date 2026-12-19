// Asks whether a newer signed build exists and remembers it, so Settings can offer it. Nothing is installed here: writing the folder needs the person's click.
import { PENDING_KEY, UPDATE_BASE, findUpdate, installedBuild } from './updater';

export async function readInstalledBuild(): Promise<number> {
  return installedBuild(async () => (await fetch(chrome.runtime.getURL('build.json'))).json());
}

export async function checkForUpdate(): Promise<void> {
  try {
    const found = await findUpdate(UPDATE_BASE, await readInstalledBuild());
    if (found) await chrome.storage.local.set({ [PENDING_KEY]: found });
    else await chrome.storage.local.remove(PENDING_KEY);
    await chrome.action.setBadgeText({ text: found ? '↑' : '' });
    if (found) await chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
  } catch {
    // Offline or the host is not set up yet: try again at the next check.
  }
}

