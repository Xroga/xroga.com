/**
 * Keeps a build session in this browser so a closed tab can continue. It is a local convenience, not durable
 * server evidence, and one account never reads another's sessions.
 */
import type { BuildSession } from './loop';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEEP = 25;
const FINISHED = ['done', 'needs_reader', 'cancelled'];

/** Told after every save so the account can hold a copy too. Unset where there is no account (tests, signed out). */
let sink: ((owner: string, session: BuildSession) => void) | undefined;
export function setSessionSink(next: typeof sink): void { sink = next; }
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
    try { storage.setItem(key(owner), JSON.stringify(all)); try { sink?.(owner, session); } catch { /* the copy is a bonus */ } return; }
    catch { all.pop(); }
  }
  throw new Error('This browser has no room to save the build. Free some space, then continue.');
}

/**
 * Builds the account holds that this browser does not. One that was still running on another device cannot be carried on from here
 * (its page is gone), so it is kept as a build waiting for the reader instead of silently starting a second run of it.
 */
export function adoptRemote(storage: Storage, owner: string, remote: BuildSession[]): number {
  const have = new Set(loadSessions(storage, owner).map((item) => item.id));
  let added = 0;
  // Oldest first, so the newest ends on top.
  for (const item of [...remote].reverse()) {
    if (have.has(item.id)) continue;
    const kept: BuildSession = FINISHED.includes(item.status)
      ? item
      : { ...item, status: 'needs_reader', question: 'This build was started on another device and stopped there. Say "continue" to carry on here.' };
    // Written directly: an adopted build is already in the account and must not be uploaded again.
    const all = [kept, ...loadSessions(storage, owner)].slice(0, KEEP);
    while (all.length) {
      try { storage.setItem(key(owner), JSON.stringify(all)); added += 1; break; }
      catch { all.pop(); }
    }
  }
  return added;
}
