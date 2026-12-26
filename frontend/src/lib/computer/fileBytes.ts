/** Whole files of the person's computer in this page, read and written through the helper in pieces, for the work Xroga does itself. */
import type { ToolAnswer } from './agent';
import { CHUNK_BYTES, toBase64 } from './saveBuild';

export type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolAnswer>;

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text), bytes = new Uint8Array(plain.length);
  for (let at = 0; at < plain.length; at += 1) bytes[at] = plain.charCodeAt(at);
  return bytes;
}

export async function readBlob(path: string, call: Call, type = ''): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 0, more = true; more;) {
    const answer = await call('read', { path, from: at, base64: true });
    if (!answer.ok) throw new Error(answer.error ?? `${path} could not be read.`);
    const piece = answer.result as { base64?: string; next?: number; more?: boolean };
    // A helper from before this read gives text, which would be a damaged file.
    if (typeof piece.base64 !== 'string') throw new Error('The connection on this computer is older than this page and is updating itself. Try again in a minute.');
    parts.push(fromBase64(piece.base64));
    if (piece.more && !(piece.next! > at)) throw new Error(`${path} could not be read to its end.`);
    at = piece.next ?? at;
    more = Boolean(piece.more);
  }
  return new Blob(parts, { type });
}
export const readBytes = async (path: string, call: Call) => new Uint8Array(await (await readBlob(path, call)).arrayBuffer());

/** Writes the whole file and has the helper say how much arrived; the reason when it did not. */
export async function writeBlob(path: string, blob: Blob, call: Call): Promise<string | undefined> {
  if (!blob.size) return `${path} came out empty.`;
  let wrote: ToolAnswer = { ok: true };
  for (let at = 0; at < blob.size; at += CHUNK_BYTES) {
    wrote = await call('write', { path, base64: await toBase64(blob.slice(at, at + CHUNK_BYTES)), ...(at ? { append: true } : {}) });
    if (!wrote.ok) return `${wrote.error ?? 'Writing failed'} (${path})`;
  }
  const size = (wrote.result as { bytes?: number } | undefined)?.bytes;
  return size !== undefined && size !== blob.size ? `${path} was not written whole: ${size} of ${blob.size} bytes.` : undefined;
}

/** Where the results go: the folder asked for (a whole file name in its place names the first result of that kind), else beside the first file. A source is never written over, also when the wanted name is its own. */
export function placeFor(sources: readonly string[], to: unknown): (name: string) => string {
  const first = sources[0] ?? '', asked = typeof to === 'string' ? to.trim() : '', ending = (path: string) => /\.(\w{2,5})$/.exec(path)?.[1]?.toLowerCase();
  let whole = asked, given = asked;
  const mark = (asked || first).includes('\\') ? '\\' : '/', above = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf(mark)));
  const same = (path: string) => path.replace(/\//g, '\\').toLowerCase(), taken = new Set(sources.map(same));
  return name => {
    const named = whole && ending(whole) && ending(whole) === ending(name) ? whole : '';
    if (named) { given = above(named); whole = ''; }
    const folder = (given || above(first)).replace(/[\\/]+$/, '');
    let path = named || `${folder}${folder ? mark : ''}${name}`;
    while (taken.has(same(path))) path = path.replace(/(\.\w+)$/, ' (new)$1');
    taken.add(same(path));
    return path;
  };
}
