/**
 * Files in a folder the reader picked, through the browser's own File System Access API: nothing is installed and
 * the browser asks for the permission itself. It cannot run commands or programs, and it cannot leave the folder.
 */
import type { ToolAnswer } from './agent';

export type Mode = 'auto' | 'ask' | 'full';

export interface FileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<Blob & { size: number; lastModified?: number }>;
  createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }>;
}
export interface FolderHandle {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterable<FolderHandle | FileHandle>;
}

const PAGE = 500;
const TEXT_CHARS = 59_000;
/** Larger files are not searched or compared: the page would run out of memory. */
const LOOK_BYTES = 20_000_000;

export const describeFolder = (name: string) => JSON.stringify({
  access: `Only the folder "${name}", picked in the web browser. This is not full computer access.`,
  paths: 'Relative to that folder; "" or "." is the folder itself.',
  tools: 'info, list, read, search, largest, duplicates, write, edit, mkdir, move, delete',
  notAvailable: 'run, open and the window, mouse and keyboard tools. Say so if the task needs them.',
  delete: 'Permanent. There is no Recycle Bin here.',
});

function parts(path: unknown): string[] {
  const list = String(path ?? '').replace(/\\/g, '/').split('/').filter(part => part && part !== '.');
  if (list.some(part => part === '..' || part === '~' || part.endsWith(':'))) throw new Error('Use a path inside the chosen folder.');
  return list;
}

async function folderAt(root: FolderHandle, list: string[], create = false): Promise<FolderHandle> {
  let folder = root;
  for (const part of list) folder = await folder.getDirectoryHandle(part, { create });
  return folder;
}

async function entryAt(root: FolderHandle, list: string[]): Promise<FolderHandle | FileHandle | undefined> {
  if (!list.length) return root;
  try {
    const parent = await folderAt(root, list.slice(0, -1));
    const name = list.at(-1)!;
    return await parent.getFileHandle(name).catch(() => parent.getDirectoryHandle(name));
  } catch {
    return undefined;
  }
}

async function* files(folder: FolderHandle, prefix: string, signal?: AbortSignal): AsyncGenerator<{ path: string; handle: FileHandle }> {
  for await (const entry of folder.values()) {
    signal?.throwIfAborted();
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') yield { path, handle: entry };
    else yield* files(entry, path, signal);
  }
}

async function put(parent: FolderHandle, name: string, data: Blob | string): Promise<void> {
  const writable = await (await parent.getFileHandle(name, { create: true })).createWritable();
  await writable.write(data);
  await writable.close();
}

async function copy(from: FolderHandle | FileHandle, parent: FolderHandle, name: string): Promise<void> {
  if (from.kind === 'file') return put(parent, name, await from.getFile());
  const made = await parent.getDirectoryHandle(name, { create: true });
  for await (const entry of from.values()) await copy(entry, made, entry.name);
}

const pattern = (name: string) => new RegExp(`^${name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');

function needsApproval(tool: string, mode: Mode): boolean {
  if (mode === 'full') return false;
  if (mode === 'ask') return ['write', 'edit', 'mkdir', 'move', 'delete'].includes(tool);
  return tool === 'delete';
}

async function run(root: FolderHandle, tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  if (tool === 'info') return JSON.parse(describeFolder(root.name));
  const list = parts(args.path);
  const path = list.join('/');
  const name = list.at(-1) ?? '';
  if (tool === 'list') {
    const folder = await folderAt(root, list);
    const all: { name: string; type: string; size?: number }[] = [];
    for await (const entry of folder.values()) all.push(entry.kind === 'file' ? { name: entry.name, type: 'file', size: (await entry.getFile()).size } : { name: entry.name, type: 'folder' });
    const from = Number(args.from) || 0;
    return { path, total: all.length, from, entries: all.slice(from, from + PAGE) };
  }
  if (tool === 'search') {
    const named = args.name ? pattern(String(args.name)) : undefined;
    const text = args.text ? String(args.text).toLowerCase() : '';
    const found: string[] = [];
    for await (const file of files(await folderAt(root, list), path, signal)) {
      if (named && !named.test(file.handle.name)) continue;
      if (text) {
        const blob = await file.handle.getFile();
        if (blob.size > LOOK_BYTES || !(await blob.text()).toLowerCase().includes(text)) continue;
      }
      found.push(file.path);
      if (found.length >= PAGE) break;
    }
    return { found, more: found.length >= PAGE };
  }
  if (tool === 'largest' || tool === 'duplicates') {
    const all: { path: string; size: number; handle: FileHandle }[] = [];
    for await (const file of files(await folderAt(root, list), path, signal)) all.push({ ...file, size: (await file.handle.getFile()).size });
    if (tool === 'largest') return { files: all.length, bytes: all.reduce((sum, file) => sum + file.size, 0), biggest: all.sort((a, b) => b.size - a.size).slice(0, 30).map(({ path, size }) => ({ path, size })) };
    const bySize = new Map<number, typeof all>();
    for (const file of all) if (file.size && file.size <= LOOK_BYTES) bySize.set(file.size, [...(bySize.get(file.size) ?? []), file]);
    const groups = new Map<string, string[]>();
    for (const same of bySize.values()) {
      if (same.length < 2) continue;
      for (const file of same) {
        signal?.throwIfAborted();
        const digest = await crypto.subtle.digest('SHA-256', await (await file.handle.getFile()).arrayBuffer());
        const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        groups.set(key, [...(groups.get(key) ?? []), file.path]);
      }
    }
    return { duplicates: [...groups.values()].filter(group => group.length > 1) };
  }
  if (!list.length) throw new Error('Name a file or folder inside the chosen folder.');
  if (tool === 'read') {
    const blob = await (await (await folderAt(root, list.slice(0, -1))).getFileHandle(name)).getFile();
    const text = await blob.text();
    if (text.slice(0, 4_000).includes('\u0000')) throw new Error('This is not a text file.');
    const from = Number(args.from) || 0;
    return { path, characters: text.length, from, text: text.slice(from, from + TEXT_CHARS) };
  }
  if (tool === 'write') {
    const text = String(args.text ?? '');
    await put(await folderAt(root, list.slice(0, -1), true), name, text);
    return { wrote: path, characters: text.length };
  }
  if (tool === 'edit') {
    const parent = await folderAt(root, list.slice(0, -1));
    const whole = await (await (await parent.getFileHandle(name)).getFile()).text();
    const old = String(args.old ?? '');
    const count = old ? whole.split(old).length - 1 : 0;
    if (count !== 1) throw new Error(`The text to replace occurs ${count} times. It must occur exactly once.`);
    await put(parent, name, whole.replace(old, () => String(args.new ?? '')));
    return { edited: path };
  }
  if (tool === 'mkdir') {
    await folderAt(root, list, true);
    return { made: path };
  }
  if (tool === 'move') {
    const to = parts(args.to);
    const source = await entryAt(root, list);
    if (!source) throw new Error(`${path} was not found.`);
    if (!to.length) throw new Error('Say where to move it.');
    if (await entryAt(root, to)) throw new Error(`${to.join('/')} already exists. Nothing was overwritten.`);
    if (to.join('/').startsWith(`${path}/`)) throw new Error('A folder cannot be moved into itself.');
    await copy(source, await folderAt(root, to.slice(0, -1), true), to.at(-1)!);
    await (await folderAt(root, list.slice(0, -1))).removeEntry(name, { recursive: true });
    return { moved: path, to: to.join('/') };
  }
  if (tool === 'delete') {
    await (await folderAt(root, list.slice(0, -1))).removeEntry(name, { recursive: true });
    return { deleted: path, permanent: true };
  }
  throw new Error('This needs full computer access. In a browser folder only files can be worked on.');
}

export async function folderTool(root: FolderHandle, mode: Mode, tool: string, args: Record<string, unknown>, approved: boolean, signal?: AbortSignal): Promise<ToolAnswer> {
  if (!approved && needsApproval(tool, mode)) return { ok: false, needsApproval: true };
  try {
    return { ok: true, result: await run(root, tool, args, signal) };
  } catch (error) {
    signal?.throwIfAborted();
    return { ok: false, error: error instanceof Error ? error.message : 'That did not work.' };
  }
}

export const canPickFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

export async function pickFolder(): Promise<FolderHandle> {
  return (window as unknown as { showDirectoryPicker(options: { mode: 'readwrite' }): Promise<FolderHandle> }).showDirectoryPicker({ mode: 'readwrite' });
}
