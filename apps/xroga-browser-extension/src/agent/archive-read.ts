// Safe readers for the two archive kinds a skill may be published in (Agent Skills Discovery RFC v0.2.0, Apache-2.0): .tar.gz and .zip. Written fresh. Nothing is written to disk and
// nothing is run: the bytes become a map of path to bytes in memory, or a refusal. The RFC's archive rules are enforced here: no path traversal or absolute paths, no symbolic or
// hard links, a limit on the unpacked size (decompression bombs are stopped while reading, not after), and a SKILL.md at the root.
export interface ArchiveLimits {
  /** Total unpacked bytes. */
  maxTotal: number;
  /** One file. */
  maxFile: number;
  maxEntries: number;
}
export const DEFAULT_LIMITS: ArchiveLimits = { maxTotal: 16 * 1024 * 1024, maxFile: 4 * 1024 * 1024, maxEntries: 2000 };

export type Unpacked = { ok: true; files: Map<string, Uint8Array> } | { ok: false; reason: string };

/** A path inside the archive, cleaned, or null when it could leave the skill folder. */
export function safePath(raw: string): string | null {
  if (!raw || raw.includes('\0') || raw.includes('\\')) return null;
  let p = raw.replace(/^(?:\.\/)+/, '');
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return null;
  p = p.replace(/\/+$/, '');
  if (!p) return null;
  const parts = p.split('/');
  if (parts.some(s => s === '..' || s === '' || s === '.')) return null;
  return parts.join('/');
}

async function readCapped(stream: ReadableStream<Uint8Array>, cap: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

async function inflate(bytes: Uint8Array, format: 'gzip' | 'deflate-raw', cap: number): Promise<Uint8Array | null> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  try {
    return await readCapped(stream as ReadableStream<Uint8Array>, cap);
  } catch {
    return null;
  }
}

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const cstr = (b: Uint8Array) => { const i = b.indexOf(0); return text(i < 0 ? b : b.subarray(0, i)); };
const octal = (b: Uint8Array) => parseInt(cstr(b).trim() || '0', 8);

export async function unpackTarGz(gz: Uint8Array, limits: ArchiveLimits = DEFAULT_LIMITS): Promise<Unpacked> {
  const tar = await inflate(gz, 'gzip', limits.maxTotal + 1024 * 1024);
  if (!tar) return { ok: false, reason: 'not a gzip archive, or it unpacks to more than the limit' };
  const files = new Map<string, Uint8Array>();
  let total = 0;
  let longName: string | undefined;
  let paxPath: string | undefined;
  let at = 0;
  while (at + 512 <= tar.length) {
    const h = tar.subarray(at, at + 512);
    if (h.every(b => b === 0)) break;
    const size = octal(h.subarray(124, 136));
    const type = String.fromCharCode(h[156] || 48);
    let name = cstr(h.subarray(0, 100));
    const prefix = cstr(h.subarray(345, 500));
    if (prefix && /^ustar/.test(cstr(h.subarray(257, 263)))) name = `${prefix}/${name}`;
    at += 512;
    if (!Number.isFinite(size) || size < 0 || at + size > tar.length) return { ok: false, reason: 'the archive is cut short or damaged' };
    const body = tar.subarray(at, at + size);
    at += Math.ceil(size / 512) * 512;
    if (type === 'x') { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text(body)); paxPath = m?.[1]; continue; }
    if (type === 'g') continue;
    if (type === 'L') { longName = cstr(body); continue; }
    if (type === '1' || type === '2') return { ok: false, reason: 'the archive holds a link, which is refused' };
    const finalName = paxPath ?? longName ?? name;
    paxPath = undefined;
    longName = undefined;
    if (type === '5') { if (safePath(finalName) === null) return { ok: false, reason: 'the archive holds an unsafe path' }; continue; }
    if (type !== '0' && type !== '\0' && type !== '7') continue; // devices, fifos and the like are skipped, never made
    const path = safePath(finalName);
    if (path === null) return { ok: false, reason: 'the archive holds an unsafe path' };
    if (size > limits.maxFile) return { ok: false, reason: `a file is larger than ${limits.maxFile} bytes` };
    total += size;
    if (total > limits.maxTotal || files.size >= limits.maxEntries) return { ok: false, reason: 'the archive unpacks to more than the limit' };
    files.set(path, body.slice());
  }
  return { ok: true, files };
}

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

export async function unpackZip(zip: Uint8Array, limits: ArchiveLimits = DEFAULT_LIMITS): Promise<Unpacked> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) if (u32(v, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { ok: false, reason: 'not a zip archive' };
  const count = u16(v, eocd + 10);
  let at = u32(v, eocd + 16);
  if (count === 0xffff || at === 0xffffffff) return { ok: false, reason: 'zip64 archives are not read' };
  if (count > limits.maxEntries) return { ok: false, reason: 'the archive unpacks to more than the limit' };
  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > zip.length || u32(v, at) !== 0x02014b50) return { ok: false, reason: 'the zip directory is damaged' };
    const flags = u16(v, at + 8);
    const method = u16(v, at + 10);
    const csize = u32(v, at + 20);
    const usize = u32(v, at + 24);
    const nameLen = u16(v, at + 28);
    const extraLen = u16(v, at + 30);
    const commentLen = u16(v, at + 32);
    const external = u32(v, at + 38);
    const local = u32(v, at + 42);
    const name = text(zip.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    const unixMode = external >>> 16;
    if ((unixMode & 0xf000) === 0xa000) return { ok: false, reason: 'the archive holds a link, which is refused' };
    if (name.endsWith('/')) { if (safePath(name) === null) return { ok: false, reason: 'the archive holds an unsafe path' }; continue; }
    const path = safePath(name);
    if (path === null) return { ok: false, reason: 'the archive holds an unsafe path' };
    if (flags & 1) return { ok: false, reason: 'an encrypted zip is not read' };
    if (usize > limits.maxFile) return { ok: false, reason: `a file is larger than ${limits.maxFile} bytes` };
    total += usize;
    if (total > limits.maxTotal) return { ok: false, reason: 'the archive unpacks to more than the limit' };
    if (local + 30 > zip.length || u32(v, local) !== 0x04034b50) return { ok: false, reason: 'the zip is damaged' };
    const dataAt = local + 30 + u16(v, local + 26) + u16(v, local + 28);
    if (dataAt + csize > zip.length) return { ok: false, reason: 'the zip is cut short' };
    const raw = zip.subarray(dataAt, dataAt + csize);
    let data: Uint8Array | null;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflate(raw, 'deflate-raw', Math.min(limits.maxFile, usize + 1));
    else return { ok: false, reason: `a zip entry uses the compression method ${method}, which is not read` };
    if (!data || data.length !== usize) return { ok: false, reason: 'a zip entry does not unpack to its declared size' };
    files.set(path, data);
  }
  return { ok: true, files };
}

export type ArchiveKind = 'tar.gz' | 'zip';

/** The archive format from the server's Content-Type, falling back to the file extension (RFC: client determines the format that way). */
export function archiveKind(contentType: string | null | undefined, url: string): ArchiveKind | null {
  const ct = (contentType ?? '').toLowerCase().split(';')[0]!.trim();
  if (ct === 'application/zip' || ct === 'application/x-zip-compressed') return 'zip';
  if (ct === 'application/gzip' || ct === 'application/x-gzip' || ct === 'application/x-tar' || ct === 'application/x-compressed-tar') return 'tar.gz';
  const path = (() => { try { return new URL(url).pathname.toLowerCase(); } catch { return url.toLowerCase(); } })();
  if (path.endsWith('.zip')) return 'zip';
  if (path.endsWith('.tar.gz') || path.endsWith('.tgz')) return 'tar.gz';
  return null;
}

export async function unpack(kind: ArchiveKind, bytes: Uint8Array, limits: ArchiveLimits = DEFAULT_LIMITS): Promise<Unpacked> {
  const r = kind === 'zip' ? await unpackZip(bytes, limits) : await unpackTarGz(bytes, limits);
  if (!r.ok) return r;
  // the skill is the whole folder at the archive root: SKILL.md must be there
  if (!r.files.has('SKILL.md')) return { ok: false, reason: 'no SKILL.md at the root of the archive' };
  return r;
}
