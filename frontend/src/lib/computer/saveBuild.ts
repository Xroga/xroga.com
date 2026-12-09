/**
 * Hand-over from Builder mode to the computer agent: the project Builder just made is downloaded by the signed-in browser
 * and written, then unpacked, on this computer by the local helper. The computer agent never builds; it only places what
 * Builder produced, so each part does its own job and the person's folder gets the result.
 */
import type { ToolAnswer } from './agent';

/** The helper accepts 12 MB per request and base64 adds a third. */
export const MAX_BUILD_BYTES = 8_000_000;
type Helper = (tool: string, args: Record<string, unknown>, approved: boolean) => Promise<ToolAnswer>;
export interface BuildSource { download(projectId: string): Promise<{ blob: Blob; filename: string }> }

const toBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

export async function saveBuild(projectId: string | null, args: Record<string, unknown>, approved: boolean, call: Helper, source: BuildSource): Promise<ToolAnswer> {
  const to = String(args.to ?? '').trim();
  if (!to) return { ok: false, error: 'Say which folder to save it in: save_build needs {to}, a folder path that does not exist yet.' };
  if (!projectId) return { ok: false, error: 'There is no project built in this chat yet. Builder mode has to make it first.' };
  const { blob, filename } = await source.download(projectId);
  if (blob.size > MAX_BUILD_BYTES) return { ok: false, error: `This project is ${(blob.size / 1e6).toFixed(1)} MB, more than can be sent in one piece. Use "Download ZIP" in the project panel, then unzip it on this computer.` };
  const zip = `${to.replace(/[\/]+$/, '')}-${filename.replace(/[^\w.-]+/g, '-') || 'source.zip'}`;
  const wrote = await call('write', { path: zip, base64: await toBase64(blob) }, approved);
  if (!wrote.ok) return wrote;
  // Unpacking asks on its own when the person's permission mode says so; an earlier Allow is never reused for it.
  const unpacked = await call('unzip', { path: zip, to }, approved);
  if (!unpacked.ok) return unpacked;
  return { ok: true, result: { folder: to, zip, bytes: blob.size, from: filename } };
}
