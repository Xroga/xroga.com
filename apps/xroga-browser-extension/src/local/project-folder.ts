/**
 * A folder the person chose, for finished files they want to see in File Explorer/Finder. The browser grants access to that one folder only;
 * nothing outside it is reachable, and the person can revoke it. Paths are checked here as well as by the browser: no `..`, no absolute
 * paths, no drive letters, no empty or reserved names. Files are written through a writable stream, which the browser commits atomically on close,
 * so a half-written file never replaces a good one.
 */
import { openDB } from 'idb';

export class FolderError extends Error {
  constructor(readonly code: 'NO_FOLDER' | 'PERMISSION' | 'BAD_PATH' | 'UNSUPPORTED', message: string) { super(message); }
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
/** Splits a relative path into safe segments or throws; the only way a path reaches the folder. */
export function safeSegments(path: string): string[] {
  if (!path || path.length > 1_000 || /^[\\/]/.test(path) || /^[a-z]:/i.test(path) || path.includes('\0')) throw new FolderError('BAD_PATH', 'The file path must be relative to the chosen folder.');
  const parts = path.split(/[\\/]+/);
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part) || RESERVED.test(part) || part.length > 200) {
      throw new FolderError('BAD_PATH', `"${part}" is not a valid file or folder name.`);
    }
  }
  return parts;
}

interface Dir { getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<Dir>; getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: unknown): Promise<void>; close(): Promise<void> }> }>; }
export interface FolderHandle extends Dir {
  name: string;
  queryPermission?(d: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(d: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

/** Writes one file below the folder. Intermediate folders are created. Returns the safe path written. */
export async function writeInFolder(root: FolderHandle, path: string, data: Uint8Array | string): Promise<string> {
  const parts = safeSegments(path);
  let dir: Dir = root;
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const file = await dir.getFileHandle(parts[parts.length - 1]!, { create: true });
  const w = await file.createWritable();
  try { await w.write(data); } catch (e) { await w.close().catch(() => undefined); throw e; }
  await w.close();
  return parts.join('/');
}

// The handle itself is kept in IndexedDB (handles can be stored there); the permission is re-checked on every use.
const DB = 'xroga-project-folder';
const open = () => openDB(DB, 1, { upgrade(d) { d.createObjectStore('handles'); } });

export async function chooseFolder(): Promise<FolderHandle> {
  const picker = (globalThis as { showDirectoryPicker?: (o: { mode: 'readwrite'; id: string }) => Promise<FolderHandle> }).showDirectoryPicker;
  if (!picker) throw new FolderError('UNSUPPORTED', 'This browser cannot let Xroga write to a chosen folder.');
  const handle = await picker({ mode: 'readwrite', id: 'xroga-project' });
  await (await open()).put('handles', handle, 'project');
  return handle;
}

/** The chosen folder if it is still granted; asks again only when `ask` is true (that needs a click). Null when none was chosen. */
export async function projectFolder(ask = false): Promise<FolderHandle | null> {
  const handle = (await (await open()).get('handles', 'project')) as FolderHandle | undefined;
  if (!handle) return null;
  let state = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (state !== 'granted' && ask) state = (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'denied';
  if (state !== 'granted') throw new FolderError('PERMISSION', 'Access to the chosen folder needs to be allowed again.');
  return handle;
}

export async function forgetFolder(): Promise<void> { await (await open()).delete('handles', 'project'); }
