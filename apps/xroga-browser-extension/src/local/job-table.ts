/**
 * The worker job table in IndexedDB instead of one `chrome.storage.local` value. Each job is its own record, so saving after one job changes writes
 * that job only (the old table was rewritten whole on every change, with every result inside it), and a large table never meets the 10 MB key/value quota.
 * A table left in `chrome.storage.local` by an earlier version is moved here once and then removed.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const LEGACY_JOBS_KEY = 'xroga_parallel_jobs_v1';
type Job = { id: string };
interface JobsDB extends DBSchema { jobs: { key: string; value: Job } }

export interface LegacyStore { get(key: string): Promise<Record<string, unknown>>; remove(key: string): Promise<void> }

export class JobTable<T extends Job> {
  #db?: Promise<IDBPDatabase<JobsDB>>;
  #migrated = false;
  constructor(private readonly legacy: LegacyStore, private readonly name = 'xroga-worker-jobs') {}
  private open() { return (this.#db ??= openDB<JobsDB>(this.name, 1, { upgrade(d) { d.createObjectStore('jobs', { keyPath: 'id' }); } })); }

  async load(): Promise<Record<string, T>> {
    const db = await this.open();
    if (!this.#migrated) {
      this.#migrated = true;
      const old = (await this.legacy.get(LEGACY_JOBS_KEY))[LEGACY_JOBS_KEY] as Record<string, T> | undefined;
      if (old && Object.keys(old).length) {
        // Copied first, removed after: a stop in between leaves the old copy to be copied again, never a loss.
        const tx = db.transaction('jobs', 'readwrite');
        for (const job of Object.values(old)) if (!(await tx.store.get(job.id))) await tx.store.put(job);
        await tx.done;
      }
      if (old !== undefined) await this.legacy.remove(LEGACY_JOBS_KEY);
    }
    return Object.fromEntries((await db.getAll('jobs')).map(j => [j.id, j as T]));
  }

  /** Makes the stored table equal to `jobs`: changed and new jobs written, removed ones deleted, in one transaction. */
  async save(jobs: Record<string, T>): Promise<void> {
    const db = await this.open();
    const tx = db.transaction('jobs', 'readwrite');
    const existing = new Map((await tx.store.getAll()).map(j => [j.id, JSON.stringify(j)]));
    for (const job of Object.values(jobs)) if (existing.get(job.id) !== JSON.stringify(job)) await tx.store.put(job);
    for (const id of existing.keys()) if (!jobs[id] && !Object.values(jobs).some(j => j.id === id)) await tx.store.delete(id);
    await tx.done;
  }

  async clear(): Promise<void> { await (await this.open()).clear('jobs'); await this.legacy.remove(LEGACY_JOBS_KEY).catch(() => undefined); }
}
