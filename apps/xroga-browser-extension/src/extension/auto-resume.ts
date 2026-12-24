// A run cut off by a lost connection (the laptop slept or closed, the network dropped) is not a failed run and not a finished one: it waits where it stopped, and when the
// Workspace connects again it goes on from its saved checkpoint, without anyone pressing Resume and without redoing finished work or paying for it twice. A run the person
// paused or stopped is never resumed this way. A run that is cut off again within STABLE_MS of its last resume has made no progress, and after MAX_AUTO such quick cuts in a row it
// waits for the person; a run that held for longer than that starts counting again, so a long task on a connection that drops now and then is never given up on.
export const MAX_AUTO = 5;
export const STABLE_MS = 10 * 60_000;
const KEY = 'xroga_auto_resume';

interface Store {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
type Entry = { pending: boolean; count: number; at?: number };
type Table = Record<string, Entry>;

const defaultStore = (): Store => chrome.storage.local as unknown as Store;

async function read(store: Store): Promise<Table> {
  const raw = (await store.get(KEY))[KEY];
  return raw && typeof raw === 'object' ? (raw as Table) : {};
}

/** The run was cut off by a lost connection: it should resume by itself when the Workspace is back. */
export async function markCutOff(conversationId: string, store: Store = defaultStore()): Promise<void> {
  const t = await read(store);
  t[conversationId] = { pending: true, count: t[conversationId]?.count ?? 0, at: t[conversationId]?.at };
  await store.set({ [KEY]: t });
}

/** The person paused or stopped it, or it ended: nothing resumes by itself. */
export async function clearCutOff(conversationId: string, store: Store = defaultStore()): Promise<void> {
  const t = await read(store);
  if (!t[conversationId]) return;
  delete t[conversationId];
  await store.set({ [KEY]: t });
}

/** One conversation, if it is due: the same counting as takeToResume, for a run the worker's own restart cut off. */
export async function takeOne(conversationId: string, store: Store = defaultStore(), now: number = Date.now()): Promise<boolean> {
  const t = await read(store);
  const e = t[conversationId];
  if (!e?.pending) return false;
  const count = e.at !== undefined && now - e.at > STABLE_MS ? 0 : e.count;
  if (count >= MAX_AUTO) { delete t[conversationId]; await store.set({ [KEY]: t }); return false; }
  t[conversationId] = { pending: false, count: count + 1, at: now };
  await store.set({ [KEY]: t });
  return true;
}

/** The conversations to resume now (each counted), oldest bookkeeping first; those past the limit are dropped. */
export async function takeToResume(store: Store = defaultStore(), now: number = Date.now()): Promise<string[]> {
  const t = await read(store);
  const out: string[] = [];
  for (const [id, e] of Object.entries(t)) {
    if (!e.pending) continue;
    const count = e.at !== undefined && now - e.at > STABLE_MS ? 0 : e.count;
    if (count >= MAX_AUTO) { delete t[id]; continue; }
    t[id] = { pending: false, count: count + 1, at: now };
    out.push(id);
  }
  await store.set({ [KEY]: t });
  return out;
}
