// Writes a verified release into the folder the person gave the extension. Nothing is switched until every other file is in place: manifest.json
// goes last, so a failure part way leaves the old manifest, and the old version keeps loading.
import { ZipFile } from '@src/agent/zip-read';

export interface FolderLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void> }> }>;
}

/** A member path that stays inside the folder: no drive, no leading slash, no backslash, no "." or ".." parts. */
export function safeMemberPath(name: string): string | undefined {
  if (!name || name.startsWith('/') || name.includes('\\') || /^[A-Za-z]:/.test(name)) return undefined;
  const parts = name.split('/').filter(Boolean);
  return parts.length && parts.every(p => p !== '.' && p !== '..' && !p.includes('\0')) ? parts.join('/') : undefined;
}

/** The one top-level folder every member shares ("Xroga-Extension/"), when there is one. */
function sharedRoot(names: string[]): string {
  const roots = new Set(names.map(n => n.split('/')[0]));
  return roots.size === 1 && names.every(n => n.includes('/')) ? `${[...roots][0]}/` : '';
}

async function put(root: FolderLike, path: string, data: Uint8Array): Promise<void> {
  const parts = path.split('/');
  let dir = root;
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const file = await dir.getFileHandle(parts[parts.length - 1]!, { create: true });
  const out = await file.createWritable();
  await out.write(data);
  await out.close();
}

export async function applyRelease(zipBytes: Uint8Array, folder: FolderLike, progress?: (done: number, total: number) => void): Promise<number> {
  const zip = new ZipFile(zipBytes);
  const files = zip.entries.filter(e => !e.isDirectory);
  const prefix = sharedRoot(files.map(e => e.name));
  const planned: Array<{ name: string; path: string }> = [];
  for (const e of files) {
    const path = safeMemberPath(prefix ? e.name.slice(prefix.length) : e.name);
    if (!path) throw new Error(`the update holds an unsafe path: ${e.name}`);
    planned.push({ name: e.name, path });
  }
  if (!planned.some(p => p.path === 'manifest.json')) throw new Error('the update holds no manifest.json');
  const ordered = [...planned.filter(p => p.path !== 'manifest.json'), ...planned.filter(p => p.path === 'manifest.json')];
  // Read every member first so a damaged archive fails before one byte is written.
  const data = new Map<string, Uint8Array>();
  for (const p of ordered) {
    const bytes = await zip.bytes(p.name);
    if (!bytes) throw new Error(`the update could not read ${p.name}`);
    data.set(p.path, bytes);
  }
  let done = 0;
  for (const p of ordered) {
    await put(folder, p.path, data.get(p.path)!);
    progress?.(++done, ordered.length);
  }
  return ordered.length;
}
