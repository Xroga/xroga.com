// Remembers the folder the person chose, in the extension's own IndexedDB (a folder handle cannot go in chrome.storage).
const DB = 'xroga-update';
const STORE = 'handles';
const KEY = 'extension-folder';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const saveFolder = (handle: FileSystemDirectoryHandle) => run('readwrite', s => s.put(handle, KEY)).then(() => undefined);
export const loadFolder = () => run<FileSystemDirectoryHandle | undefined>('readonly', s => s.get(KEY));
export const forgetFolder = () => run('readwrite', s => s.delete(KEY)).then(() => undefined);
