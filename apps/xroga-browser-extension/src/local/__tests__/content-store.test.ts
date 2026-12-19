import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { CHUNK_BYTES, IdbManifests, LocalContentStore, type ByteBackend } from '../content-store';

class MemBytes implements ByteBackend {
  files = new Map<string, Uint8Array>();
  failWith?: string;
  async write(id: string, i: number, b: Uint8Array) { if (this.failWith) { const e = new Error('full'); e.name = this.failWith; throw e; } this.files.set(`${id}/${i}`, b); }
  async read(id: string, i: number) { return this.files.get(`${id}/${i}`) ?? null; }
  async remove(id: string) { for (const k of [...this.files.keys()]) if (k.startsWith(id + '/')) this.files.delete(k); }
}
const make = (owner = 'u1', bytes = new MemBytes()) => ({ bytes, store: new LocalContentStore(bytes, new IdbManifests('t-' + Math.random()), owner) });

describe('local content store', () => {
  it('keeps text of any size whole, in several chunks, without splitting a character', async () => {
    const { bytes, store } = make();
    const text = ('é😀日本x').repeat(1_200_000); // well over 4 MB of UTF-8
    const ref = await store.putText('run', 'tool-result', text);
    expect(ref.bytes).toBeGreaterThan(CHUNK_BYTES * 2);
    expect([...bytes.files.keys()].length).toBeGreaterThan(2);
    expect(await store.getText(ref.id)).toBe(text);
  });
  it('stores an empty text', async () => {
    const { store } = make();
    expect(await store.getText((await store.putText('r', 'k', '')).id)).toBe('');
  });
  it('refuses damaged or incomplete content instead of returning it', async () => {
    const { bytes, store } = make();
    const ref = await store.putText('r', 'k', 'hello world');
    bytes.files.set(`${ref.id}/0`, new TextEncoder().encode('hello w0rld'));
    await expect(store.getText(ref.id)).rejects.toMatchObject({ code: 'DAMAGED' });
    bytes.files.delete(`${ref.id}/0`);
    await expect(store.getText(ref.id)).rejects.toMatchObject({ code: 'DAMAGED' });
  });
  it('keeps one account from reading another account\'s content', async () => {
    const shared = new MemBytes(); const name = 'shared-' + Math.random();
    const a = new LocalContentStore(shared, new IdbManifests(name), 'u1'); const b = new LocalContentStore(shared, new IdbManifests(name), 'u2');
    const ref = await a.putText('r', 'k', 'private');
    await expect(b.getText(ref.id)).rejects.toMatchObject({ code: 'WRONG_OWNER' });
    expect((await b.list()).length).toBe(0);
  });
  it('reports a full disk clearly and leaves earlier items intact', async () => {
    const { bytes, store } = make();
    const ok = await store.putText('r', 'k', 'safe');
    bytes.failWith = 'QuotaExceededError';
    await expect(store.putText('r', 'k', 'x'.repeat(100))).rejects.toMatchObject({ code: 'QUOTA' });
    bytes.failWith = undefined;
    expect(await store.getText(ok.id)).toBe('safe');
    expect((await store.list()).length).toBe(1);
  });
  it('previews without reading the whole and removes only what it is told to', async () => {
    const { bytes, store } = make();
    const ref = await store.putText('r', 'k', 'abcdefghij');
    expect(await store.preview(ref.id, 4)).toBe('abcd');
    await store.remove(ref.id);
    expect(bytes.files.size).toBe(0);
    await expect(store.getText(ref.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
