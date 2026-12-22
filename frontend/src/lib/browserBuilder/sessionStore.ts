/**
 * Keeps a build session in this browser so a closed tab can continue. It is a local convenience, not durable
 * server evidence, and one account never reads another's sessions.
 */
import type { BuildSession } from './loop';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Earlier versions kept besides the newest build of every project. */
const KEEP = 10;
const key = (owner: string) => 'xroga-builder-sessions:' + owner;

export function loadSessions(storage: Storage, owner: string): BuildSession[] {
  try {
    const value = JSON.parse(storage.getItem(key(owner)) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is BuildSession => Boolean(item) && typeof item.id === 'string' && typeof item.status === 'string') : [];
  } catch { return []; }
}

/**
 * What may be dropped next: the oldest build a newer one of the same project replaces, and only then the oldest project.
 * Ten changes to one product must not cost the person another product made earlier.
 */
function dropOne(all: BuildSession[], projectsToo: boolean): boolean {
  const seen = new Set<string>();
  let replaced = -1;
  all.forEach((item, index) => { const project = item.project ?? item.id; if (seen.has(project)) replaced = index; seen.add(project); });
  if (replaced < 0 && !projectsToo) return false;
  all.splice(replaced < 0 ? all.length - 1 : replaced, 1);
  return true;
}

/** Newest first. When space runs out the oldest sessions go; if even one cannot be kept, the reader is told. */
export function saveSession(storage: Storage, owner: string, session: BuildSession): void {
  const all = [session, ...loadSessions(storage, owner).filter((item) => item.id !== session.id)];
  const projects = new Set(all.map((item) => item.project ?? item.id)).size;
  while (all.length > projects + KEEP && dropOne(all, false)) { /* earlier versions only */ }
  while (all.length) {
    try { storage.setItem(key(owner), JSON.stringify(all)); return; }
    catch { dropOne(all, true); }
  }
  throw new Error('This browser has no room to save the build. Free some space, then continue.');
}
