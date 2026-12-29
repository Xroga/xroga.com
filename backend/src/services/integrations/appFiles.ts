/**
 * Files for and from connected apps: attach, upload, send, and read what an app gives back.
 *
 * A file the person attached is only named to the model. The plan they approve carries its name, size and fingerprint, and
 * the file itself leaves Xroga after the approval was used, for exactly the approved tool. Until then it is held here in
 * memory for as long as an approval lives. When it is gone (a restart, or too late) nothing is sent and the person is told.
 * The method follows OpenConnector's transit files; the code is Xroga's own.
 */
import { createHash, randomBytes } from 'node:crypto';
import { prepareAttachments, type ChatAttachment } from '../../ai/attachments.js';
import { boundedPublicGet, publicHttpsUrl } from '../../security/egress/urlPolicy.js';
import { severalAtOnce } from './severalAtOnce.js';

type Json = Record<string, unknown>;
const obj = (value: unknown): Json | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : undefined);

export interface AppFile { name: string; mimeType: string; bytes: Buffer }
/** A file inside a prepared plan. The fingerprint binds the approval to these exact bytes. */
export interface FileRef { name: string; mimetype: string; size: number; sha256: string; xroga_file: true }

const LIFE_MS = 20 * 60_000;
/** What this one process may hold for everybody together; the oldest file goes first. */
const ROOM = 192 * 1024 * 1024;
const MAX_FILE = 25 * 1024 * 1024;
const held = new Map<string, { file: AppFile; until: number }>();

function hold(key: string, file: AppFile, now = Date.now()): void {
  held.delete(key);
  held.set(key, { file, until: now + LIFE_MS });
  let used = [...held.values()].reduce((sum, one) => sum + one.file.bytes.length, 0);
  for (const [old, one] of held) {
    if (one.until > now && used <= ROOM) continue;
    if (old === key) continue;
    held.delete(old); used -= one.file.bytes.length;
  }
}
function take(key: string, now = Date.now()): AppFile | undefined {
  const one = held.get(key);
  if (one && one.until <= now) { held.delete(key); return undefined; }
  return one?.file;
}

export const fingerprint = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const cleanName = (name: unknown): string => (typeof name === 'string' ? name : '').replace(/[\\/\x00-\x1f\x7f"<>|:*?]+/g, '_').replace(/^\.+/, '').trim().slice(-180) || 'file';

/** The bytes behind the attachments of a message, each under a name of its own. */
export async function attachedFiles(attachments: readonly ChatAttachment[]): Promise<AppFile[]> {
  const files: AppFile[] = [];
  for (const one of attachments) {
    const name = cleanName(one.name), mimeType = one.mimeType?.trim() || /^data:([^;,]+)/.exec(one.url)?.[1] || 'application/octet-stream';
    const comma = one.url.indexOf(',');
    const bytes = !one.url.startsWith('data:') ? (await boundedPublicGet(publicHttpsUrl(one.url).href, { maxBytes: MAX_FILE, timeoutMs: 20_000, maxRedirects: 3 })).bytes
      : /;base64/i.test(one.url.slice(0, comma)) ? Buffer.from(one.url.slice(comma + 1), 'base64') : Buffer.from(decodeURIComponent(one.url.slice(comma + 1)), 'utf8');
    if (!bytes.length) continue;
    let own = name;
    for (let n = 2; files.some((file) => file.name === own); n++) own = name.replace(/(\.[^.]*)?$/, (end) => ` (${n})${end}`);
    files.push({ name: own, mimeType, bytes: Buffer.from(bytes) });
  }
  return files;
}

function follow(root: Json, value: unknown): Json | undefined {
  let node = obj(value);
  for (let hops = 0; node && typeof node.$ref === 'string' && hops < 8; hops++) {
    let at: unknown = root;
    for (const part of node.$ref.replace(/^#\//, '').split('/')) at = obj(at)?.[part];
    node = obj(at);
  }
  return node;
}
const isFile = (rule: Json | undefined): boolean => rule?.file_uploadable === true;

/** The same schema, where a field that takes a file takes the name of an attached one. */
export function schemaWithFiles(schema: unknown, names: readonly string[]): { schema: unknown; takesFiles: boolean } {
  const root = obj(schema);
  let takesFiles = false;
  if (!root) return { schema, takesFiles };
  const visit = (value: unknown, depth: number): unknown => {
    if (Array.isArray(value)) return value.map((item) => visit(item, depth + 1));
    const record = obj(value);
    if (!record || depth > 14) return value;
    if (isFile(record) || isFile(follow(root, record))) {
      takesFiles = true;
      const about = typeof record.description === 'string' ? `${record.description} ` : '';
      return names.length ? { type: 'string', enum: [...names], description: `${about}Give the name of the attached file.` } : { type: 'string', description: `${about}Takes a file the person attached. None is attached.` };
    }
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, visit(item, depth + 1)]));
  };
  return { schema: visit(root, 0), takesFiles };
}

/** Walks the chosen arguments beside the tool's schema and gives every file field to `use`. */
function mapFileFields(schema: unknown, args: Json, use: (value: unknown) => unknown): Json {
  const root = obj(schema) ?? {};
  const visit = (raw: unknown, value: unknown, depth: number): unknown => {
    const rule = follow(root, raw);
    if (!rule || depth > 14 || value === undefined || value === null) return value;
    if (isFile(rule) || isFile(obj(raw))) return Array.isArray(value) ? value.map(use) : use(value);
    const choice = [...(Array.isArray(rule.anyOf) ? rule.anyOf : []), ...(Array.isArray(rule.oneOf) ? rule.oneOf : [])].find((one) => {
      const form = follow(root, one);
      return isFile(form) || isFile(follow(root, form?.items)) || (Array.isArray(value) ? form?.type === 'array' : typeof value === 'object' && form?.type === 'object');
    });
    if (choice) return visit(choice, value, depth + 1);
    if (Array.isArray(value)) return value.map((item) => visit(rule.items, item, depth + 1));
    const record = obj(value), fields = obj(rule.properties);
    return record && fields ? Object.fromEntries(Object.entries(record).map(([key, item]) => [key, visit(fields[key], item, depth + 1)])) : value;
  };
  return visit(root, args, 0) as Json;
}

/** Puts the attached files into the chosen arguments and holds them until the action was approved. */
export function withFiles(userId: string, schema: unknown, args: Json, files: readonly AppFile[]): { arguments: Json; missing: boolean } {
  let missing = false;
  const next = mapFileFields(schema, args, (value) => {
    const file = files.find((one) => one.name === value);
    if (!file) { missing = true; return undefined; }
    const sha256 = fingerprint(file.bytes);
    hold(`${userId}:${sha256}`, file);
    return { name: file.name, mimetype: file.mimeType, size: file.bytes.length, sha256, xroga_file: true } satisfies FileRef;
  });
  // An optional field with nothing in it is left out, so that what is approved is exactly what is sent.
  return { arguments: JSON.parse(JSON.stringify(next)) as Json, missing };
}

/** Holds the files of a request with several steps, so that a step after an approval still has them. The run keeps only these marks. */
export function keepFiles(userId: string, files: readonly AppFile[]): FileRef[] {
  return files.map((file) => {
    const sha256 = fingerprint(file.bytes);
    hold(`${userId}:${sha256}`, file);
    return { name: file.name, mimetype: file.mimeType, size: file.bytes.length, sha256, xroga_file: true };
  });
}

const isRef = (value: unknown): value is FileRef => { const one = obj(value); return one?.xroga_file === true && typeof one.sha256 === 'string' && typeof one.name === 'string'; };
export const refsIn = (value: unknown): FileRef[] => isRef(value) ? [value] : Array.isArray(value) ? value.flatMap(refsIn) : obj(value) ? Object.values(value as Json).flatMap(refsIn) : [];

export class AppFileError extends Error {
  readonly code: string;
  constructor(code: 'APP_FILE_GONE' | 'APP_FILE_NOT_SENT', message: string) { super(message); this.name = 'AppFileError'; this.code = code; }
}

/** The held files of a plan, or a plain refusal when one is no longer here or is not the approved one. */
export function heldFiles(userId: string, args: unknown): Map<string, AppFile> {
  return new Map(refsIn(args).map((ref) => {
    const file = take(`${userId}:${ref.sha256}`);
    if (!file || fingerprint(file.bytes) !== ref.sha256) throw new AppFileError('APP_FILE_GONE', `The file ${ref.name} is no longer here, so nothing was sent. Attach it again and ask once more.`);
    return [ref.sha256, file];
  }));
}

/** The storage the app provider signs its uploads for. Nothing else is ever sent a file. */
const STORAGE = /(^|\.)(composio\.dev|amazonaws\.com|r2\.cloudflarestorage\.com|blob\.core\.windows\.net|storage\.googleapis\.com)$/;
export function storageAddress(address: unknown): string {
  try {
    const url = publicHttpsUrl(String(address));
    if (STORAGE.test(url.hostname.toLowerCase())) return url.href;
  } catch { /* refused below */ }
  throw new AppFileError('APP_FILE_NOT_SENT', 'The app gave no safe place to put the file, so nothing was sent.');
}

export interface UploadRequest { toolkit_slug: string; tool_slug: string; filename: string; mimetype: string; md5: string }
export interface UploadPlace { key?: unknown; new_presigned_url?: unknown; newPresignedUrl?: unknown; metadata?: { storage_backend?: unknown } }

/** Uploads every file of an approved plan and gives back the arguments the app understands. */
export async function sendFiles(args: Json, files: ReadonlyMap<string, AppFile>, input: { toolkit: string; toolSlug: string; signal?: AbortSignal; place(request: UploadRequest): Promise<UploadPlace>; put?: typeof fetch }): Promise<Json> {
  const keys = new Map<string, string>();
  await Promise.all([...files].map(async ([sha256, file]) => {
    const place = await input.place({ toolkit_slug: input.toolkit, tool_slug: input.toolSlug, filename: file.name, mimetype: file.mimeType, md5: createHash('md5').update(file.bytes).digest('hex') });
    const address = storageAddress(place.new_presigned_url ?? place.newPresignedUrl);
    if (typeof place.key !== 'string' || !place.key) throw new AppFileError('APP_FILE_NOT_SENT', 'The app gave no place to put the file, so nothing was sent.');
    const answer = await (input.put ?? fetch)(address, { method: 'PUT', redirect: 'error', body: new Uint8Array(file.bytes), signal: AbortSignal.any([AbortSignal.timeout(60_000), ...(input.signal ? [input.signal] : [])]),
      headers: { 'content-type': file.mimeType, ...(place.metadata?.storage_backend === 'azure_blob_storage' ? { 'x-ms-blob-type': 'BlockBlob' } : {}) } });
    await answer.body?.cancel().catch(() => undefined);
    if (!answer.ok) throw new AppFileError('APP_FILE_NOT_SENT', `The file ${file.name} could not be uploaded, so nothing was sent.`);
    keys.set(sha256, place.key);
  }));
  const swap = (value: unknown): unknown => isRef(value) ? { name: value.name, mimetype: value.mimetype, s3key: keys.get(value.sha256) } : Array.isArray(value) ? value.map(swap)
    : obj(value) ? Object.fromEntries(Object.entries(value as Json).map(([key, item]) => [key, swap(item)])) : value;
  return swap(args) as Json;
}

/** Files an app gave back: an object with a signed address, a type and often a name. */
export function filesGiven(data: unknown): Array<{ url: string; name: string; mimeType: string }> {
  const found = new Map<string, { url: string; name: string; mimeType: string }>();
  const visit = (value: unknown, depth: number): void => {
    if (depth > 10) return;
    if (Array.isArray(value)) { value.forEach((item) => visit(item, depth + 1)); return; }
    const record = obj(value);
    if (!record) return;
    if (typeof record.s3url === 'string') {
      try {
        const url = storageAddress(record.s3url);
        found.set(url, { url, name: cleanName(record.name ?? decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '')), mimeType: typeof record.mimetype === 'string' ? record.mimetype : 'application/octet-stream' });
      } catch { /* not a file of the provider's storage */ }
    }
    Object.values(record).forEach((item) => visit(item, depth + 1));
  };
  visit(data, 0);
  return [...found.values()];
}

export interface ReceivedFile { name: string; mimeType: string; text: string; id: string }
/** Fetches what an app gave back, reads its words, and keeps it a short time for the person to download. */
export async function receiveFiles(data: unknown, signal?: AbortSignal, get: typeof boundedPublicGet = boundedPublicGet, inside: readonly AppFile[] = []): Promise<ReceivedFile[]> {
  const keep = async (one: AppFile): Promise<ReceivedFile> => {
    const id = randomBytes(32).toString('base64url'), file = { ...one, name: cleanName(one.name) };
    hold(`out:${id}`, file);
    const read = await prepareAttachments([{ url: `data:${file.mimeType};base64,${file.bytes.toString('base64')}`, name: file.name, mimeType: file.mimeType }]);
    return { name: file.name, mimeType: file.mimeType, id, text: read.documents[0]?.text ?? '' };
  };
  const fetched = await severalAtOnce(filesGiven(data), async (one): Promise<ReceivedFile | undefined> => {
    try {
      const got = await get(one.url, { maxBytes: MAX_FILE, timeoutMs: 20_000, maxRedirects: 0, ...(signal ? { signal } : {}) });
      return got.statusCode >= 400 ? undefined : await keep({ name: one.name, mimeType: one.mimeType, bytes: Buffer.from(got.bytes) });
    } catch { signal?.throwIfAborted(); return undefined; }
  }, 6);
  const files = [...fetched, ...await severalAtOnce(inside.filter((one) => one.bytes.length <= MAX_FILE), (one) => keep(one).catch(() => undefined), 6)];
  return files.flatMap((one) => one ?? []);
}
export const appFileAddress = (file: Pick<ReceivedFile, 'id'>): string =>
  `${process.env.XROGA_API_PUBLIC_URL?.trim().replace(/\/+$/, '') || 'https://api.xroga.com'}/api/app-files/${file.id}`;
/** The address holds 256 random bits and lives as long as the file is held: whoever was given it may download this one file. */
export const receivedFile = (id: string): AppFile | undefined => (/^[A-Za-z0-9_-]{43}$/.test(id) ? take(`out:${id}`) : undefined);
