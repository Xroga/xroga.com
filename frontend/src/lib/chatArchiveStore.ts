import type { ChatArchiveEntry } from './chatArchive';
import { putWhole } from './storageSafe';

/**
 * The full local copy of every saved chat, kept in the reader's own browser database. localStorage holds only a small
 * recent list for quick reading; nothing here is trimmed, capped or dropped to make room. All of it stays on the
 * reader's computer.
 */
const DB_PREFIX = 'xroga_chat_archive_v1';
/** One database per account on this computer: an account switch never shows or removes another account's chats. */
const dbName = (): string | null => {
  try { const owner = localStorage.getItem('xroga-cache-owner'); return owner ? `${DB_PREFIX}:${owner}` : null; } catch { return null; }
};
const STORE = 'entries';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const name = dbName();
    if (typeof indexedDB === 'undefined' || !name) { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(name, 1);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
  });
}

/** True only when the write transaction completed. */
export async function putArchiveEntries(entries: ChatArchiveEntry[]): Promise<boolean> {
  if (typeof window === 'undefined' || !entries.length) return false;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
      for (const entry of entries) putWhole(tx.objectStore(STORE), entry, entry.id);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function deleteArchiveEntry(id: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).delete(id);
    });
    db.close();
  } catch { /* best effort */ }
}

export async function allArchiveEntries(): Promise<ChatArchiveEntry[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openDb();
    const entries = await new Promise<ChatArchiveEntry[]>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as ChatArchiveEntry[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return entries;
  } catch {
    return [];
  }
}
