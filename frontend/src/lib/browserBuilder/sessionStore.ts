/**
 * Keeps a build session in this browser so a closed tab can continue. It is a local convenience, not durable
 * server evidence, and one account never reads another's sessions.
 */
import type { BuildSession } from './loop';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEEP = 10;
const key = (owner: string) => 'xroga-builder-sessions:' + owner;

export function loadSessions(storage: Storage, owner: string): BuildSession[] {
  try {
    const value = JSON.parse(storage.getItem(key(owner)) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is BuildSession => Boolean(item) && typeof item.id === 'string' && typeof item.status === 'string') : [];
  } catch { return []; }
}

/** Newest first. When space runs out the oldest sessions go; if even one cannot be kept, the reader is told. */
export function saveSession(storage: Storage, owner: string, session: BuildSession): void {
  const all = [session, ...loadSessions(storage, owner).filter((item) => item.id !== session.id)].slice(0, KEEP);
  while (all.length) {
    try { storage.setItem(key(owner), JSON.stringify(all)); return; }
    catch { all.pop(); }
  }
  throw new Error('This browser has no room to save the build. Free some space, then continue.');
}
