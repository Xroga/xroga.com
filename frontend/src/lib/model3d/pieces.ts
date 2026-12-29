/**
 * Finished pieces of a long film, kept on the device while it is made: a page that was closed, a phone that ran out of memory or a graphics chip that stopped
 * costs one piece and not the film. Gone when the film is saved, or after three days.
 */
export interface FilmPiece { data: ArrayBuffer; sizes: number[]; keys: boolean[]; head: Uint8Array; tone?: VideoColorSpaceInit; at: number }
export interface PieceStore { read(piece: number): Promise<FilmPiece | undefined>; keep(piece: number, value: FilmPiece): Promise<void>; clear(): Promise<void> }

const DAYS = 3 * 24 * 60 * 60 * 1000;
/**
 * The same name for the same film of the same model in the same size. The triangles are not asked: a slow device tidies fewer of them away, so the
 * same plan can have more of them the next time.
 */
export function filmName(model: { size: readonly number[]; parts: ReadonlyArray<{ id: string; color?: unknown }> }, ...rest: unknown[]): string {
  let h = 2166136261, g = 5381; const text = JSON.stringify([model.size.map((v) => v.toPrecision(3)), model.parts.map((part) => [part.id, part.color]), rest]);
  for (let i = 0; i < text.length; i += 1) { h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0; g = (Math.imul(g, 33) + text.charCodeAt(i)) >>> 0; }
  return h.toString(36) + g.toString(36);
}
const open = () => new Promise<IDBDatabase>((done, fail) => { const ask = indexedDB.open('xroga-films', 1); ask.onupgradeneeded = () => { ask.result.createObjectStore('pieces'); }; ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error ?? new Error('No storage')); });
const over = <T>(ask: IDBRequest<T>) => new Promise<T>((done, fail) => { ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error ?? new Error('No storage')); });

/** Kept on the device where that is possible, otherwise only for as long as the page is open. */
export async function piecesOf(name: string): Promise<PieceStore> {
  const own = new Map<number, FilmPiece>(), here: PieceStore = { read: async (piece) => own.get(piece), keep: async (piece, value) => void own.set(piece, value), clear: async () => own.clear() };
  let base: IDBDatabase; try { base = await open(); } catch { return here; }
  const pieces = (mode: IDBTransactionMode) => base.transaction('pieces', mode).objectStore('pieces'), range = IDBKeyRange.bound(`${name}:`, `${name}:~`);
  // Only a finished write is safe from a closing page; the answer to the request comes earlier.
  const written = (value: FilmPiece, key: string) => new Promise<void>((done, fail) => { const job = base.transaction('pieces', 'readwrite', { durability: 'strict' }); job.oncomplete = () => done(); job.onabort = job.onerror = () => fail(job.error ?? new Error('No storage')); job.objectStore('pieces').put(value, key); });
  try { const cursor = pieces('readwrite').openCursor(); cursor.onsuccess = () => { const at = cursor.result; if (!at) return; if (Date.now() - ((at.value as FilmPiece).at ?? 0) > DAYS) at.delete(); at.continue(); }; } catch { return here; }
  return {
    read: async (piece) => own.get(piece) ?? await over(pieces('readonly').get(`${name}:${piece}`) as IDBRequest<FilmPiece | undefined>).catch(() => undefined),
    // Storage that is full must not end the film: the piece then stays in memory.
    keep: async (piece, value) => { try { await written(value, `${name}:${piece}`); } catch { own.set(piece, value); } },
    clear: async () => { own.clear(); await over(pieces('readwrite').delete(range)).catch(() => undefined); base.close(); },
  };
}
