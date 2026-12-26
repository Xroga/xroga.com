/**
 * Room on the device's disk for work that is too large for its memory: a finished file is written there piece by piece, and
 * the finished stretches of a long film are kept, so that work goes on where it stopped. Shared by all heavy rendering.
 * Everything lies in the browser's own private folder and is taken away again.
 */
import type { StreamTargetChunk } from 'mediabunny';

const MADE = 'xroga-made', PARTS = 'xroga-parts', DAY = 86_400_000;
let own: string | undefined;
type Folder = FileSystemDirectoryHandle & { entries(): AsyncIterableIterator<[string, FileSystemHandle]> };
const root = async (): Promise<Folder | undefined> => {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory || typeof FileSystemFileHandle === 'undefined' || !('createWritable' in FileSystemFileHandle.prototype)) return;
  try { return await navigator.storage.getDirectory() as Folder; } catch { return undefined; }
};

/** This page's own mark. It is held as long as the page is open, so another page can tell what was left behind. */
async function mark(): Promise<string> {
  if (own) return own;
  own = crypto.randomUUID();
  if (navigator.locks) await new Promise<void>(held => { void navigator.locks.request(`xroga-made-${own}`, () => { held(); return new Promise<never>(() => {}); }).catch(() => held()); });
  void sweep();
  return own;
}
/** Files of pages that are closed, and stretches nobody came back for within three days. */
async function sweep() {
  const base = await root();
  if (!base || !navigator.locks) return;
  try {
    const held = new Set((await navigator.locks.query()).held?.map(lock => lock.name)), made = await base.getDirectoryHandle(MADE, { create: true }) as Folder, parts = await base.getDirectoryHandle(PARTS, { create: true }) as Folder;
    for await (const [name] of made.entries()) if (!held.has(`xroga-made-${name.slice(0, 36)}`)) await made.removeEntry(name).catch(() => {});
    for await (const [name, folder] of parts.entries()) {
      let newest = 0;
      if (folder.kind === 'directory') for await (const [, one] of (folder as Folder).entries()) if (one.kind === 'file') newest = Math.max(newest, (await (one as FileSystemFileHandle).getFile()).lastModified);
      if (Date.now() - newest > 3 * DAY) await parts.removeEntry(name, { recursive: true }).catch(() => {});
    }
  } catch { /* Another page may be tidying up at the same moment. */ }
}

/** True on a device with little memory, or one that does not say how much it has and is held in the hand. */
export const weak = () => { const { deviceMemory } = navigator as Navigator & { deviceMemory?: number }; return deviceMemory !== undefined ? deviceMemory <= 4 : /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)); };
/** Bytes the browser will still let this site keep; unknown counts as plenty. */
export async function freeRoom(): Promise<number> { try { const { quota, usage } = await navigator.storage.estimate(); return quota === undefined ? Infinity : quota - (usage ?? 0); } catch { return Infinity; } }

export interface DiskFile { writable: WritableStream<StreamTargetChunk>; done(name: string, type: string): Promise<File>; drop(): Promise<void> }
async function diskFile(folder: Folder, name: string): Promise<DiskFile> {
  const handle = await folder.getFileHandle(name, { create: true }), out = await handle.createWritable();
  return {
    writable: out as unknown as WritableStream<StreamTargetChunk>,
    // The file stays on the disk; what is handed on only points to it.
    async done(title, type) { const file = await handle.getFile(); return new File([file], title, { type }); },
    async drop() { await out.abort().catch(() => {}); await folder.removeEntry(name).catch(() => {}); },
  };
}
/** Somewhere on the disk for a file being made, or nothing where the browser offers none. */
export async function madeOnDisk(): Promise<DiskFile | undefined> {
  const base = await root();
  if (!base) return;
  try { return await diskFile(await base.getDirectoryHandle(MADE, { create: true }) as Folder, `${await mark()}-${crypto.randomUUID()}`); } catch { return undefined; }
}

/** The finished stretches of one long piece of work. A stretch counts only once it was closed, so half a one is never used. */
export interface Stretches { has(index: number): Promise<File | undefined>; open(index: number): Promise<DiskFile>; clear(): Promise<void> }
export async function stretches(work: string): Promise<Stretches | undefined> {
  const base = await root();
  if (!base) return;
  try {
    await mark();
    const key = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(work)))].map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 40);
    const all = await base.getDirectoryHandle(PARTS, { create: true }), folder = await all.getDirectoryHandle(key, { create: true }) as Folder;
    return {
      async has(index) { try { const file = await (await folder.getFileHandle(`${index}`)).getFile(); return file.size ? file : undefined; } catch { return undefined; } },
      open: index => diskFile(folder, `${index}`),
      async clear() { await all.removeEntry(key, { recursive: true }).catch(() => {}); },
    };
  } catch { return undefined; }
}

/** Where a long film may be parted: about every `wanted` pictures, but never while one part gives way to the next. */
export function partedAt(parts: ReadonlyArray<{ frames: number; first: boolean }>, wanted: number, change = 0): number[] {
  const total = parts.reduce((sum, part) => sum + part.frames, 0), busy: Array<[number, number]> = [];
  let at = 0;
  parts.forEach((part, i) => { if (change && part.first && i) busy.push([at, at + Math.min(change, Math.floor(part.frames * 0.8))]); at += part.frames; });
  const cuts = [0];
  while (total - cuts.at(-1)! > wanted * 1.5) {
    let next = cuts.at(-1)! + wanted;
    for (let moved = true; moved;) { moved = false; for (const [from, to] of busy) if (next >= from && next < to) { next = to; moved = true; } }
    if (next >= total - wanted * 0.25) break;
    cuts.push(next);
  }
  return [...cuts, total];
}
/** What is still to come, in words, once enough was done to tell. */
export function timeLeft(part: number, seconds: number): string {
  if (part < 0.03 || seconds < 6 || part >= 1) return '';
  const left = seconds / part * (1 - part);
  return left < 8 ? '' : left < 55 ? `, about ${Math.max(10, Math.round(left / 10) * 10)} seconds left` : left < 3300 ? `, about ${Math.max(1, Math.round(left / 60))} min left` : `, about ${(left / 3600).toFixed(1)} hours left`;
}
