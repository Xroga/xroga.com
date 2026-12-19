/**
 * Local content store: large text and files stay on the user's own device. Bytes go to the Origin Private File System in checksummed chunks;
 * a small manifest per item goes to IndexedDB (through `idb`, already the extension's database layer). `chrome.storage.local` holds only
 * the reference, never the content. Nothing here talks to the network.
 *
 * Integrity: every item is sealed with a SHA-256 of the whole and a chunk count; reading verifies both and refuses a damaged item.
 * Quota: `usage()` reports the browser's own estimate, `persist()` asks the browser not to evict; a write the disk or quota refuses
 * fails with a clear error and leaves earlier items intact. Nothing is ever deleted except by an explicit `remove`.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const CHUNK_BYTES = 4 * 1024 * 1024;

export interface ContentManifest {
  id: string; ownerId: string; runId: string; kind: string;
  bytes: number; chars: number; chunks: number; sha256: string; createdAt: number;
}
export interface ContentRef { id: string; bytes: number; chars: number; sha256: string }

export class LocalContentError extends Error {
  constructor(readonly code: 'NOT_FOUND' | 'DAMAGED' | 'QUOTA' | 'WRONG_OWNER', message: string) { super(message); }
}

/** Where the bytes live. OPFS in the product, memory in tests. */
export interface ByteBackend {
  write(id: string, index: number, bytes: Uint8Array): Promise<void>;
  read(id: string, index: number): Promise<Uint8Array | null>;
  remove(id: string): Promise<void>;
}
/** Where the manifests live. IndexedDB in the product, memory in tests. */
export interface ManifestBackend {
  put(m: ContentManifest): Promise<void>;
  get(id: string): Promise<ContentManifest | undefined>;
  remove(id: string): Promise<void>;
  list(ownerId: string): Promise<ContentManifest[]>;
}

export async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
}

export class LocalContentStore {
  constructor(private readonly bytes: ByteBackend, private readonly manifests: ManifestBackend, private readonly owner: string) {}

  /** Stores text of any length. Chunks are cut on byte boundaries that never split a UTF-8 character. */
  async putText(runId: string, kind: string, text: string): Promise<ContentRef> {
    return this.putBytes(runId, kind, new TextEncoder().encode(text), text.length);
  }

  async putBytes(runId: string, kind: string, data: Uint8Array, chars = 0): Promise<ContentRef> {
    const id = crypto.randomUUID();
    const sha256 = await sha256Bytes(data);
    let chunks = 0;
    try {
      for (let at = 0; at < data.length || chunks === 0; chunks++) {
        let end = Math.min(data.length, at + CHUNK_BYTES);
        while (end < data.length && (data[end] & 0xc0) === 0x80) end--; // back up to the start of a character
        await this.bytes.write(id, chunks, data.slice(at, end));
        at = end;
        if (at >= data.length) { chunks++; break; }
      }
      const manifest: ContentManifest = { id, ownerId: this.owner, runId, kind, bytes: data.length, chars, chunks, sha256, createdAt: Date.now() };
      await this.manifests.put(manifest);
    } catch (error) {
      await this.bytes.remove(id).catch(() => undefined); // only this item's own partial write
      const name = (error as { name?: string } | null)?.name;
      if (name === 'QuotaExceededError') throw new LocalContentError('QUOTA', 'There is not enough storage space on this device to keep this result.');
      throw error;
    }
    return { id, bytes: data.length, chars, sha256 };
  }

  private async manifest(id: string): Promise<ContentManifest> {
    const m = await this.manifests.get(id);
    if (!m) throw new LocalContentError('NOT_FOUND', 'No such stored content.');
    if (m.ownerId !== this.owner) throw new LocalContentError('WRONG_OWNER', 'This content belongs to another account.');
    return m;
  }

  async getBytes(id: string): Promise<Uint8Array> {
    const m = await this.manifest(id);
    const out = new Uint8Array(m.bytes); let at = 0;
    for (let i = 0; i < m.chunks; i++) {
      const part = await this.bytes.read(id, i);
      if (!part || at + part.length > m.bytes) throw new LocalContentError('DAMAGED', 'Stored content is incomplete.');
      out.set(part, at); at += part.length;
    }
    if (at !== m.bytes || await sha256Bytes(out) !== m.sha256) throw new LocalContentError('DAMAGED', 'Stored content failed its checksum.');
    return out;
  }
  async getText(id: string): Promise<string> { return new TextDecoder().decode(await this.getBytes(id)); }

  /** The first characters, reading only the first chunk. For listings and handoffs; never the checksum-verified whole. */
  async preview(id: string, chars: number): Promise<string> {
    const m = await this.manifest(id);
    const first = await this.bytes.read(id, 0);
    if (!first) throw new LocalContentError('DAMAGED', 'Stored content is incomplete.');
    return new TextDecoder().decode(first).slice(0, chars) + (m.chunks > 1 || first.length < m.bytes ? '' : '');
  }

  async remove(id: string): Promise<void> { await this.manifest(id); await this.bytes.remove(id); await this.manifests.remove(id); }
  list(): Promise<ContentManifest[]> { return this.manifests.list(this.owner); }
  /** Removes everything this account stored on the device (Delete everything). */
  async clearAll(): Promise<void> { for (const m of await this.list()) await this.remove(m.id); }
}

// ---- product backends -------------------------------------------------------------------------------------------------

export class OpfsBackend implements ByteBackend {
  constructor(private readonly root = 'xroga-content') {}
  private async dir(id: string, create: boolean) {
    const base = await navigator.storage.getDirectory();
    const top = await base.getDirectoryHandle(this.root, { create });
    return top.getDirectoryHandle(id, { create });
  }
  async write(id: string, index: number, bytes: Uint8Array) {
    const file = await (await this.dir(id, true)).getFileHandle(String(index), { create: true });
    const w = await file.createWritable();
    try { await w.write(bytes as BufferSource); } finally { await w.close(); }
  }
  async read(id: string, index: number) {
    try { return new Uint8Array(await (await (await (await this.dir(id, false)).getFileHandle(String(index))).getFile()).arrayBuffer()); }
    catch (e) { if ((e as { name?: string }).name === 'NotFoundError') return null; throw e; }
  }
  async remove(id: string) {
    try { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle(this.root); await top.removeEntry(id, { recursive: true }); }
    catch (e) { if ((e as { name?: string }).name !== 'NotFoundError') throw e; }
  }
}

interface ContentDB extends DBSchema { content: { key: string; value: ContentManifest; indexes: { ownerId: string } } }
export class IdbManifests implements ManifestBackend {
  #db?: Promise<IDBPDatabase<ContentDB>>;
  constructor(private readonly name = 'xroga-local-content') {}
  private open() {
    return (this.#db ??= openDB<ContentDB>(this.name, 1, { upgrade(d) { d.createObjectStore('content', { keyPath: 'id' }).createIndex('ownerId', 'ownerId'); } }));
  }
  async put(m: ContentManifest) { await (await this.open()).put('content', m); }
  async get(id: string) { return (await this.open()).get('content', id); }
  async remove(id: string) { await (await this.open()).delete('content', id); }
  async list(ownerId: string) { return (await this.open()).getAllFromIndex('content', 'ownerId', ownerId); }
}

/** The browser's own numbers for this device's storage; never invented, null when the browser does not say. */
export async function storageUsage(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted: (await navigator.storage.persisted?.()) ?? false };
}
/** Asks the browser to keep this storage unless the person clears it. True when granted. */
export async function requestPersistence(): Promise<boolean> {
  return typeof navigator !== 'undefined' && !!navigator.storage?.persist && (await navigator.storage.persist());
}
