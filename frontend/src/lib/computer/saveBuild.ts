/**
 * Hand-over from Builder mode to the computer agent: the project Builder just made is downloaded by the signed-in browser
 * and written, then unpacked, on this computer by the local helper. The computer agent never builds; it only places what
 * Builder produced, so each part does its own job and the person's folder gets the result.
 */
import type { ToolAnswer } from './agent';
import { markDone, type Notes } from './checkpoint';

/** A project already placed in a folder is not sent again: asking twice must not loop or fail on the existing folder. */
const saved = new Map<string, { zip: string; bytes: number; from: string }>();

/** One request carries at most 12 MB, so a project is sent in pieces of this size; the project itself has no size limit. */
export const CHUNK_BYTES = 4_000_000;
type Helper = (tool: string, args: Record<string, unknown>, approved: boolean) => Promise<ToolAnswer>;
export interface BuildSource { download(projectId: string): Promise<{ blob: Blob; filename: string }> }

export const toBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/**
 * A write that adds to a file is sent encoded: connect windows already open understand that form, and would overwrite
 * the file if given plain text to add.
 */
export async function inParts(tool: string, args: Record<string, unknown>, send: (args: Record<string, unknown>) => Promise<ToolAnswer>): Promise<ToolAnswer> {
  if (tool !== 'write' || String(args.append) !== 'true' || args.base64) return send(args);
  const { text, ...rest } = args;
  if (!text) return { ok: false, error: 'There is no text to add.' };
  return send({ ...rest, append: true, base64: await toBase64(new Blob([String(text)])) });
}

export async function saveBuild(projectId: string | null, args: Record<string, unknown>, approved: boolean, call: Helper, source: BuildSource, notes?: Notes): Promise<ToolAnswer> {
  const to = String(args.to ?? '').trim();
  if (!to) return { ok: false, error: 'Say which folder to save it in: save_build needs {to}, a folder path that does not exist yet.' };
  if (!projectId) return { ok: false, error: 'There is no project built in this chat yet. Builder mode has to make it first.' };
  const done = saved.get(`${projectId}|${to}`);
  if (done) return { ok: true, result: { folder: to, ...done, alreadySaved: true } };
  const { blob, filename } = await source.download(projectId);
  const zip = `${to.replace(/[\/]+$/, '')}-${filename.replace(/[^\w.-]+/g, '-') || 'source.zip'}`;
  for (let at = 0; at === 0 || at < blob.size; at += CHUNK_BYTES) {
    const wrote = await call('write', { path: zip, base64: await toBase64(blob.slice(at, at + CHUNK_BYTES)), ...(at ? { append: true } : {}) }, approved);
    if (!wrote.ok) return wrote;
  }
  // Unpacking asks on its own when the person's permission mode says so; an earlier Allow is never reused for it.
  const unpacked = await call('unzip', { path: zip, to }, approved);
  if (!unpacked.ok) return unpacked;
  saved.set(`${projectId}|${to}`, { zip, bytes: blob.size, from: filename });
  markDone(`Saved the project Builder made (${filename}) on this computer`, `${to} (the project folder), ${zip} (its zip)`, notes);
  return { ok: true, result: { folder: to, zip, bytes: blob.size, from: filename } };
}
