/**
 * Files made here. A message keeps their description; the files themselves stay in this browser, so they are still there after
 * a reload. The database is emptied when another person signs in (`USER_SCOPED_DATABASES`). Private chats store nothing.
 */
import type { MadeFile } from './render';
import type { CameraRequest } from './requests';

export interface MadeCard { id: string; name: string; type: string; size: number; seconds?: number; width?: number; height?: number; thumbnail?: string; notes?: string[]; videoId?: string; pictureId?: string; paperId?: string; designId?: string; /** Not a file: a camera watched live, started by the person. */ camera?: Omit<CameraRequest, 'tool' | 'name'> }

/** All made files together; the oldest are let go first. */
const ROOM = 1.5 * 1024 ** 3;
const files = new Map<string, File>();

export function keepMade(made: MadeFile, videoId?: string, pictureId?: string, designId?: string): MadeCard {
  const id = crypto.randomUUID(), { file, seconds, width, height, thumbnail, notes } = made;
  files.set(id, file);
  let total = [...files.values()].reduce((sum, one) => sum + one.size, 0);
  for (const [key, one] of files) { if (total <= ROOM || key === id) break; files.delete(key); total -= one.size; }
  return { id, name: file.name, type: file.type, size: file.size, ...(seconds ? { seconds } : {}), ...(width ? { width, height } : {}), ...(thumbnail ? { thumbnail } : {}), ...(notes.length ? { notes } : {}), ...(videoId ? { videoId } : {}), ...(pictureId ? { pictureId } : {}), ...(designId ? { designId } : {}) };
}
export const cardOfCamera = ({ tool: _tool, name, ...camera }: CameraRequest): MadeCard => ({ id: crypto.randomUUID(), name, type: 'xroga/camera', size: 0, camera });
export const madeFile = (id: string): File | undefined => files.get(id);

export const MADE_DATABASE = 'xroga-made-v1';
/** The most kept on the disk; less where the browser gives less. */
const DISK = 4 * 1024 ** 3;
interface Kept { id: string; file: File; size: number; made: number }
/** Opened for each use and closed again, so signing out can always delete it. */
async function store<Value>(mode: IDBTransactionMode, work: (files: IDBObjectStore, facts: IDBObjectStore) => IDBRequest<Value>): Promise<Value> {
  const database = await new Promise<IDBDatabase>((done, fail) => { const open = indexedDB.open(MADE_DATABASE, 1); open.onupgradeneeded = () => { open.result.createObjectStore('files', { keyPath: 'id' }); open.result.createObjectStore('facts', { keyPath: 'id' }); }; open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error); });
  try {
    return await new Promise<Value>((done, fail) => { const moving = database.transaction(['files', 'facts'], mode), asked = work(moving.objectStore('files'), moving.objectStore('facts')); moving.oncomplete = () => done(asked.result); moving.onerror = () => fail(moving.error); moving.onabort = () => fail(moving.error); });
  } finally { database.close(); }
}
const forget = (id: string) => store('readwrite', (kept, facts) => { kept.delete(id); return facts.delete(id); });

/** Puts the files of these cards on the disk. The oldest make room; a browser that stores nothing only loses them on reload. */
export async function storeMade(cards: readonly MadeCard[]): Promise<void> {
  for (const card of cards) {
    const file = files.get(card.id);
    if (!file) continue;
    try {
      const { quota = Infinity, usage = 0 } = await navigator.storage?.estimate?.().catch(() => ({})) as { quota?: number; usage?: number } ?? {};
      const known = (await store<Array<Omit<Kept, 'file'>>>('readonly', (_kept, facts) => facts.getAll())).sort((a, b) => a.made - b.made);
      let total = known.reduce((sum, one) => sum + one.size, 0), room = Math.max(0, quota - usage - 64 * 1024 ** 2);
      while (known.length && (total + file.size > DISK || file.size > room)) { const oldest = known.shift()!; await forget(oldest.id); total -= oldest.size; room += oldest.size; }
      if (file.size > room) continue;
      const facts = { id: card.id, size: file.size, made: Date.now() };
      await store('readwrite', (kept, list) => { kept.put({ ...facts, file }); return list.put(facts); });
    } catch { /* The file is still open on this page and can be saved from its card. */ }
  }
}
/** The file of a card, also from an earlier visit. */
export async function recallMade(card: Pick<MadeCard, 'id' | 'name' | 'type'>): Promise<File | undefined> {
  const open = files.get(card.id);
  if (open) return open;
  const kept = await store<Kept | undefined>('readonly', one => one.get(card.id)).catch(() => undefined);
  if (!kept) return;
  const file = kept.file instanceof File ? kept.file : new File([kept.file], card.name, { type: card.type });
  files.set(card.id, file);
  return file;
}
