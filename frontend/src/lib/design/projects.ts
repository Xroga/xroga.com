/**
 * Designs kept in this browser so they can be changed later: the description, what was made for it, and earlier versions.
 * The database is on the list that is emptied when another person signs in (`USER_SCOPED_DATABASES`).
 */
import { designLimits, type RawDesign } from './design';

export const DESIGN_DATABASE = 'xroga-designs-v1';
export interface DesignProject { id: string; raw: RawDesign; revisions: RawDesign[]; /** Made pictures by what they were made from, and the person's own files as F1, F2… */ assets: Record<string, Blob>; changed: number }

/** Opened for each use and closed again, so signing out can always delete it. */
async function store<Value>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<Value>): Promise<Value> {
  const database = await new Promise<IDBDatabase>((done, fail) => { const open = indexedDB.open(DESIGN_DATABASE, 1); open.onupgradeneeded = () => { open.result.createObjectStore('designs', { keyPath: 'id' }); }; open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error); });
  try {
    return await new Promise<Value>((done, fail) => { const moving = database.transaction('designs', mode), asked = work(moving.objectStore('designs')); moving.oncomplete = () => done(asked.result); moving.onerror = () => fail(moving.error); moving.onabort = () => fail(moving.error); });
  } finally { database.close(); }
}
/** Also here in memory, for a browser that refuses to store anything. */
const open = new Map<string, DesignProject>();
export async function designProject(id: string): Promise<DesignProject | undefined> { return open.get(id) ?? await store<DesignProject | undefined>('readonly', one => one.get(id)).catch(() => undefined); }
export async function nextDesignId(): Promise<string> {
  const ids = [...open.keys(), ...(await store('readonly', one => one.getAllKeys()).catch(() => [])).map(String)];
  return `D${Math.max(0, ...ids.map(id => Number(id.slice(1)) || 0)) + 1}`;
}
export async function keepDesign(project: DesignProject): Promise<void> {
  open.set(project.id, project);
  await store('readwrite', one => one.put(project)).catch(() => undefined);
  // The oldest go when there are many; their finished files are not touched.
  const ids = (await store<DesignProject[]>('readonly', one => one.getAll()).catch(() => [])).sort((a, b) => b.changed - a.changed).slice(40).map(one => one.id);
  for (const id of ids) { open.delete(id); await store('readwrite', one => one.delete(id)).catch(() => undefined); }
}
/** The design with its previous state remembered. */
export const revised = (project: DesignProject, raw: RawDesign, assets: Record<string, Blob>): DesignProject => ({ ...project, raw, assets, changed: Date.now(), revisions: [...project.revisions, project.raw].slice(-designLimits.revisions) });
