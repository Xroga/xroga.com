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
  del(key: string): Promise<void>;
}

const PREFIX = 'xroga-builder-sessions:';

export function createBuilderStore(disk: Disk, local: Local) {
  const memory = new Map<string, string>();
  const heavy = (key: string) => key.startsWith(PREFIX);
  const ready = (async () => {
    let saved: Record<string, string> = {};
    try { saved = await disk.all(); } catch { /* no IndexedDB: saves stay in this tab only */ }
    for (const [key, value] of Object.entries(saved)) if (!memory.has(key)) memory.set(key, value);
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
      void ready.then(() => disk.put(key, value)).catch(() => { /* the copy in memory still carries this tab */ });
    },
    removeItem: (key: string) => {
      if (!heavy(key)) return local.removeItem(key);
      memory.delete(key);
      void ready.then(() => disk.del(key)).catch(() => undefined);
    },
  };
  return { store, ready };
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
  del: async (key) => { await run('readwrite', (table) => table.delete(key)); },
};
