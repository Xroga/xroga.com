import { browserDisk, type Disk } from './builderStore';

/** A picture taken while a build was tested, with what it was a picture of. */
export interface Shot { picture: string; label: string }

export const PHONE_SHOT = 'On a phone screen, while it was tested';
export const DESKTOP_SHOT = 'On a desktop screen, while its look was checked';

// Pictures are large, so only the latest of the latest builds are kept. They stay on this device.
const KEY = 'xroga-builder-shots';
const PER_BUILD = 6;
const BUILDS = 8;

export function createShots(disk: Disk) {
  const held = new Map<string, Shot[]>();
  const watchers = new Set<() => void>();
  const tell = () => { for (const run of watchers) run(); };
  const read = (text: string | undefined): [string, Shot[]][] => {
    try { const value: unknown = JSON.parse(text ?? '[]'); return Array.isArray(value) ? value as [string, Shot[]][] : []; } catch { return []; }
  };
  let loading: Promise<void> | undefined;
  /** Brings back what was saved; pictures taken since the page opened stay in front. */
  const load = () => loading ??= (async () => {
    const saved = read(await disk.get?.(KEY));
    for (const [id, list] of saved) if (!held.has(id)) held.set(id, list);
    if (saved.length) tell();
  })().catch(() => { loading = undefined; });
  return {
    load,
    get: (id: string): Shot[] | undefined => held.get(id),
    subscribe: (run: () => void) => { watchers.add(run); void load(); return () => { watchers.delete(run); }; },
    add: async (id: string, picture: string, label: string) => {
      const before = held.get(id) ?? [];
      if (before.at(-1)?.picture === picture) return;
      const list = [...before, { picture, label }].slice(-PER_BUILD);
      held.set(id, list);
      tell();
      const change = (old: string | undefined) => {
        const saved = read(old);
        const earlier = saved.find(([other]) => other === id)?.[1] ?? [];
        // After a reload the earlier pictures of this build are on the disk and not yet here.
        const all = [...earlier.filter((shot) => !list.some((now) => now.picture === shot.picture)), ...list].slice(-PER_BUILD);
        return JSON.stringify([...saved.filter(([other]) => other !== id), [id, all]].slice(-BUILDS));
      };
      // A picture that cannot be saved is still shown; the build never waits on it or fails for it.
      try { await (disk.update ? disk.update(KEY, change) : disk.put(KEY, change(await disk.get?.(KEY)))); } catch { /* shown all the same */ }
    },
  };
}

export const shots = createShots(browserDisk);
