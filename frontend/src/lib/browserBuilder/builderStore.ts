/**
 * Where saved builds are kept: IndexedDB in the reader's own browser, which has room for whole projects. They used to go into
 * localStorage, whose small quota filled up and then stopped the chat session and history from being saved. Nothing is kept on
 * Xroga's servers. Small marks (a build is running in this tab) stay in localStorage.
 *
 * The rest of the builder reads and writes synchronously, so the saved builds are held in memory and written through to
 * IndexedDB. `ready` resolves once the earlier saves, including any left in localStorage, have been loaded.
 */
type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & Partial<Pick<Storage, 'key' | 'length'>>;
export interface Disk {
  all(): Promise<Record<string, string>>;
  put(key: string, value: string): Promise<void>;
  /** Reads and writes in one step that no other tab can come between. */
  update?(key: string, change: (old: string | undefined) => string): Promise<void>;
  get?(key: string): Promise<string | undefined>;
  del(key: string): Promise<void>;
}

const PREFIX = 'xroga-builder-sessions:';
const TABLES = 'xroga-builder-tables:';

type Entries = Map<string, unknown>;
const read = (text: string | undefined): Entries | undefined => {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as unknown;
    if (Array.isArray(value)) return new Map(value.map((item, at) => [String((item as { id?: unknown } | null)?.id ?? at), item]));
    return value && typeof value === 'object' ? new Map(Object.entries(value)) : undefined;
  } catch { return undefined; }
};
/**
 * What this tab changed since `before`, put into what is saved now. All builds of a person are one entry, and every tab used to
 * write its own copy of it back whole: a build made in one tab was erased by the next save of another, and its preview was gone.
 */
export function mergeSaved(saved: string | undefined, before: string | undefined, mine: string): string {
  if (saved === undefined || saved === before) return mine;
  const there = read(saved), was = read(before) ?? new Map<string, unknown>(), now = read(mine);
  if (!there || !now) return mine;
  const list = mine.trimStart().startsWith('[');
  const changed = [...now].filter(([id, item]) => !was.has(id) || JSON.stringify(was.get(id)) !== JSON.stringify(item));
  const ids = new Set(changed.map(([id]) => id));
  // The newest come first, so what this tab changed leads.
  const all: Array<[string, unknown]> = [...changed, ...[...there].filter(([id]) => !ids.has(id) && !(was.has(id) && !now.has(id)))];
  return JSON.stringify(list ? all.map(([, item]) => item) : Object.fromEntries(all));
}

export interface Told { tell(key: string): void; heard(run: (key: string) => void): void }

export function createBuilderStore(disk: Disk, local: Local, tabs?: Told, changed?: () => void) {
  const memory = new Map<string, string>();
  const heavy = (key: string) => key.startsWith(PREFIX) || key.startsWith(TABLES);
  /** What this tab knows to be saved, and the entries it still has to write. */
  const base = new Map<string, string>();
  const dirty = new Set<string>();
  let writing: Promise<void> | undefined;
  const write = () => (writing ??= (async () => {
    await ready;
    for (let key = [...dirty][0]; key !== undefined; key = [...dirty][0]) {
      dirty.delete(key);
      const mine = memory.get(key), before = base.get(key);
      if (mine === undefined) continue;
      let whole = mine;
      try {
        if (disk.update) await disk.update(key, (old) => (whole = mergeSaved(old, before, mine)));
        else await disk.put(key, mine);
      } catch { continue; /* the copy in memory still carries this tab */ }
      if (memory.get(key) === mine) { memory.set(key, whole); base.set(key, whole); if (whole !== mine) changed?.(); } else base.set(key, mine);
      tabs?.tell(key);
    }
  })().finally(() => { writing = undefined; if (dirty.size) void write(); }));
  const ready = (async () => {
    let saved: Record<string, string> = {};
    try { saved = await disk.all(); } catch { /* no IndexedDB: saves stay in this tab only */ }
    for (const [key, value] of Object.entries(saved)) if (!memory.has(key)) { memory.set(key, value); base.set(key, value); }
    // Builds an older version left in localStorage move to IndexedDB, which frees that space for the chat.
    const old: string[] = [];
    for (let at = 0; at < (local.length ?? 0); at++) { const key = local.key?.(at); if (key && heavy(key)) old.push(key); }
    for (const key of old) {
      const value = local.getItem(key);
      if (value !== null && !memory.has(key)) {
        memory.set(key, value);
        try { await disk.put(key, value); } catch { continue; }
      }
      local.removeItem(key);
    }
  })();
  const store = {
    getItem: (key: string) => (heavy(key) ? memory.get(key) ?? null : local.getItem(key)),
    setItem: (key: string, value: string) => {
      if (!heavy(key)) return local.setItem(key, value);
      memory.set(key, value);
      dirty.add(key);
      void write();
    },
    removeItem: (key: string) => {
      if (!heavy(key)) return local.removeItem(key);
      memory.delete(key);
      base.delete(key);
      dirty.delete(key);
      void ready.then(() => disk.del(key)).catch(() => undefined);
    },
  };
  // Another tab saved: its builds are shown here too, a moment later and all at once.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = new Set<string>();
  const get = disk.get;
  if (get) tabs?.heard((key) => {
    if (!heavy(key)) return;
    heard.add(key);
    timer ??= setTimeout(() => {
      timer = undefined;
      const keys = [...heard];
      heard.clear();
      void (async () => {
        await ready;
        await writing;
        let new_ = false;
        for (const key of keys) {
          const now = await get(key).catch(() => undefined);
          // Something changed here meanwhile is written first, and that takes the other tab's builds in.
          if (now === undefined || dirty.has(key) || memory.get(key) !== base.get(key) || now === memory.get(key)) continue;
          memory.set(key, now);
          base.set(key, now);
          new_ = true;
        }
        if (new_) changed?.();
      })();
    }, 800);
  });
  return { store, ready };
}

/** Tells the other tabs of this browser which entry was saved. */
export function otherTabs(): Told | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  const channel = new BroadcastChannel('xroga-builder-saved');
  return { tell: (key) => { try { channel.postMessage(key); } catch { /* the other tabs then read it when opened */ } }, heard: (run) => { channel.onmessage = (event) => { if (typeof event.data === 'string') run(event.data); }; } };
}

const DB = 'xroga_builder_v1';
const TABLE = 'kv';
const open = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(TABLE)) request.result.createObjectStore(TABLE); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
});
const run = async <T>(mode: IDBTransactionMode, use: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = use(db.transaction(TABLE, mode).objectStore(TABLE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB failed'));
    });
  } finally { db.close(); }
};

export const browserDisk: Disk = {
  all: async () => {
    const keys = await run('readonly', (table) => table.getAllKeys());
    const out: Record<string, string> = {};
    for (const key of keys) { const value = await run('readonly', (table) => table.get(key)); if (typeof value === 'string') out[String(key)] = value; }
    return out;
  },
  put: async (key, value) => { await run('readwrite', (table) => table.put(value, key)); },
  get: async (key) => { const value: unknown = await run('readonly', (table) => table.get(key)); return typeof value === 'string' ? value : undefined; },
  update: async (key, change) => {
    const db = await open();
    try {
      await new Promise<void>((resolve, reject) => {
        const work = db.transaction(TABLE, 'readwrite');
        const table = work.objectStore(TABLE), old = table.get(key);
        old.onsuccess = () => { try { table.put(change(typeof old.result === 'string' ? old.result : undefined), key); } catch (error) { work.abort(); reject(error as Error); } };
        work.oncomplete = () => resolve();
        work.onerror = work.onabort = () => reject(work.error ?? new Error('IndexedDB failed'));
      });
    } finally { db.close(); }
  },
  del: async (key) => { await run('readwrite', (table) => table.delete(key)); },
};
