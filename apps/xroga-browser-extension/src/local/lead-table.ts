/**
 * The lead book, one record per lead in IndexedDB. It was one `chrome.storage.local` value holding every lead: each save rewrote the whole book, and Chrome then handed the old and
 * the new book to every open part of the extension, so saving got slower as a hunt grew. Now a save writes the leads that changed. A book left by an earlier version is moved here once.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

interface Entry { id: string; order: number; lead: { id: string } }
interface LeadsDB extends DBSchema { leads: { key: string; value: Entry } }
interface OldPlace { get(): Promise<Array<{ id: string }> | undefined>; remove(): Promise<void> }

export class LeadTable<T extends { id: string }> {
  #db?: Promise<IDBPDatabase<LeadsDB>>;
  #seen = new Map<string, { order: number; json: string }>();
  #moved = false;
  constructor(private readonly old: OldPlace, private readonly name = 'xroga-leads') {}
  #open() { return (this.#db ??= openDB<LeadsDB>(this.name, 1, { upgrade(d) { d.createObjectStore('leads', { keyPath: 'id' }); } })); }

  async get(): Promise<T[]> {
    const db = await this.#open();
    if (!this.#moved) {
      const before = await this.old.get();
      if (before?.length) {
        // Copied first, removed after: a stop in between leaves the old copy to be copied again, never a loss.
        const tx = db.transaction('leads', 'readwrite');
        for (const [i, lead] of before.entries()) if (!(await tx.store.get(lead.id))) await tx.store.put({ id: lead.id, order: i, lead });
        await tx.done;
      }
      if (before !== undefined) await this.old.remove();
      this.#moved = true;
    }
    const entries = (await db.getAll('leads')).sort((a, b) => a.order - b.order);
    this.#seen = new Map(entries.map(e => [e.id, { order: e.order, json: JSON.stringify(e.lead) }]));
    return entries.map(e => e.lead as T);
  }

  /** Makes the book equal to `leads`: new and changed ones are written, missing ones deleted, all or nothing. */
  async set(leads: T[]): Promise<void> {
    const db = await this.#open();
    if (!this.#moved) await this.get();
    const next = new Map<string, { order: number; json: string }>();
    let last = -1;
    for (const v of this.#seen.values()) last = Math.max(last, v.order);
    const tx = db.transaction('leads', 'readwrite');
    const writes: Array<Promise<unknown>> = [];
    for (const lead of leads) {
      const json = JSON.stringify(lead);
      const had = this.#seen.get(lead.id);
      const order = had?.order ?? ++last;
      next.set(lead.id, { order, json });
      if (had?.json !== json) writes.push(tx.store.put({ id: lead.id, order, lead: JSON.parse(json) as T }));
    }
    for (const id of this.#seen.keys()) if (!next.has(id)) writes.push(tx.store.delete(id));
    await Promise.all([...writes, tx.done]);
    this.#seen = next;
  }

  async clear(): Promise<void> {
    await (await this.#open()).clear('leads');
    await this.old.remove();
    this.#seen.clear();
  }
}
