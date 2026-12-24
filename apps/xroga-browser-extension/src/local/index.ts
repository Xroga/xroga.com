import { PAIR_KEY } from '../xroga/device';
import { IdbManifests, LocalContentStore, OpfsBackend } from './content-store';

let shared: { owner: string; store: LocalContentStore } | undefined;
/** The device's content store for the signed-in account. Content never leaves the device through this module. */
export async function localContent(): Promise<LocalContentStore> {
  const state = await chrome.storage.local.get(PAIR_KEY);
  const owner = typeof state[PAIR_KEY] === 'string' ? (state[PAIR_KEY] as string) : 'local';
  if (!shared || shared.owner !== owner) shared = { owner, store: new LocalContentStore(new OpfsBackend(), new IdbManifests(), owner) };
  return shared.store;
}
