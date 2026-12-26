/**
 * Keeps a build session in this browser so a closed tab can continue. It is a local convenience, not durable
 * server evidence, and one account never reads another's sessions.
 */
import type { BuildFiles, BuildSession } from './loop';
import { TABLE_FILE } from './modelSteps';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Earlier versions kept besides the newest build of every project. */
const KEEP = 10;
const key = (owner: string) => 'xroga-builder-sessions:' + owner;
const tableKey = (owner: string) => 'xroga-builder-tables:' + owner;
const REF = 'xroga-table:';

/** Attached tables are the same in every version of a build, so each is kept once and the versions point at it. */
function eachFiles(session: BuildSession, change: (body: string) => string): BuildSession {
  const turn = (files: BuildFiles) => (Object.keys(files).some((path) => TABLE_FILE.test(path))
    ? Object.fromEntries(Object.entries(files).map(([path, body]) => [path, TABLE_FILE.test(path) ? change(body) : body])) : files);
  return { ...session, ...(session.files ? { files: turn(session.files) } : {}), ...(session.base ? { base: turn(session.base) } : {}), ...(session.best ? { best: { ...session.best, files: turn(session.best.files) } } : {}),
    ...(session.past ? { past: session.past.map(turn) } : {}), ...(session.future ? { future: session.future.map(turn) } : {}) };
}
const nameOf = (body: string) => { let hash = 2166136261; for (let i = 0; i < body.length; i++) hash = Math.imul(hash ^ body.charCodeAt(i), 16777619); return REF + (hash >>> 0).toString(36) + ':' + body.length; };
const tablesOf = (storage: Storage, owner: string): Record<string, string> => { try { return JSON.parse(storage.getItem(tableKey(owner)) ?? '{}') as Record<string, string>; } catch { return {}; } };

export function loadSessions(storage: Storage, owner: string): BuildSession[] {
  try {
    const value = JSON.parse(storage.getItem(key(owner)) ?? '[]');
    if (!Array.isArray(value)) return [];
    const sessions = value.filter((item): item is BuildSession => Boolean(item) && typeof item.id === 'string' && typeof item.status === 'string');
    let tables: Record<string, string> | undefined;
    return sessions.map((item) => eachFiles(item, (body) => (body.startsWith(REF) ? (tables ??= tablesOf(storage, owner))[body] ?? body : body)));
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
    try {
      const tables: Record<string, string> = {};
      const kept = JSON.stringify(all.map((item) => eachFiles(item, (body) => { const name = body.startsWith(REF) ? body : nameOf(body); if (name !== body) tables[name] = body; return name; })));
      const before = storage.getItem(tableKey(owner)), now = Object.keys(tables).length ? JSON.stringify(tables) : null;
      // The rows are written before the versions that point at them.
      if (now !== null && now !== before) storage.setItem(tableKey(owner), now);
      storage.setItem(key(owner), kept);
      if (now === null && before !== null) storage.removeItem(tableKey(owner));
      return;
    }
    catch { dropOne(all, true); }
  }
  throw new Error('This browser has no room to save the build. Free some space, then continue.');
}
