/**
 * Models kept on the person's own computer. A file streams from its publisher straight into this browser's private
 * folder, is checked, and is used again by every later project. When a publisher refuses web pages, the person's own
 * computer fetches the file instead (computerFetch.ts). Nothing passes through Xroga.
 */
import { fetchOnComputer, sha256 as hex } from './computerFetch';
import { SOURCES, type ModelChoice, type ModelWish, type Source } from './sources';

const FOLDER = 'xroga-assets';
/** Larger than any model in either source; a wrong answer is not written without end. */
export const MOST_BYTES = 120 * 1024 * 1024;

/** The only addresses a model is ever fetched from, whatever a catalogue answers. */
export const ALLOWED = /^https:\/\/(grab3d\.com\/dl\/[a-z0-9-]+\/|polyfork\.dev\/cdn\/|huggingface\.co\/datasets\/allenai\/objaverse\/resolve\/main\/glbs\/000-\d{3}\/(?=[A-Za-z0-9]+\.glb))[A-Za-z0-9-]+\.glb$/;
/** Hugging Face hands a file over from its own file hosts; nothing else may redirect. */
const HANDS_ON = /^https:\/\/([a-z0-9.-]+\.)?(huggingface\.co|hf\.co)\//;

export interface Kept extends ModelChoice { bytes: number; sha256: string; savedAt: string }

export interface Deps {
  sources?: readonly Source[];
  /** The private folder; the browser's own when not given. */
  folder?: () => Promise<FileSystemDirectoryHandle>;
  estimate?: () => Promise<{ quota?: number; usage?: number }>;
  /** Fetches on the person's computer what a page may not; undefined when no computer may be used. */
  computer?: (choice: ModelChoice, most: number) => Promise<ArrayBuffer | undefined>;
}

const browserFolder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
const isGlb = (bytes: ArrayBuffer) => bytes.byteLength > 12 && new DataView(bytes).getUint32(0, true) === 0x46546c67 && new DataView(bytes).getUint32(8, true) === bytes.byteLength;

/** The kept copy, only when it is still the whole file that was saved. */
async function readKept(choice: ModelChoice, at: FileSystemDirectoryHandle): Promise<ArrayBuffer | undefined> {
  try {
    const note = JSON.parse(await (await (await at.getFileHandle(`${choice.file}.json`)).getFile()).text()) as Kept;
    const bytes = await (await (await at.getFileHandle(choice.file)).getFile()).arrayBuffer();
    // A publisher that has replaced the file (another size) is fetched again.
    if (choice.bytes && choice.bytes !== note.bytes) return undefined;
    return bytes.byteLength === note.bytes && await hex(bytes) === note.sha256 ? bytes : undefined;
  } catch {
    return undefined;
  }
}

async function download(choice: ModelChoice, at: FileSystemDirectoryHandle, deps: Deps): Promise<ArrayBuffer> {
  if (!ALLOWED.test(choice.url)) throw new Error('not-allowed');
  const handedOn = choice.source === 'Objaverse';
  let response: Response;
  try {
    response = await fetch(choice.url, { credentials: 'omit', redirect: handedOn ? 'follow' : 'error' });
  } catch (error) {
    // A browser reports a refused cross-site read as a TypeError. The person's own computer is not bound by that rule.
    if (!(error instanceof TypeError)) throw error;
    const fetched = await (deps.computer ?? fetchOnComputer)(choice, MOST_BYTES);
    if (!fetched) throw error;
    response = new Response(fetched, { headers: { 'content-length': String(fetched.byteLength) } });
  }
  if (response.url && handedOn && !HANDS_ON.test(response.url)) throw new Error('not-allowed');
  if (!response.ok || !response.body) throw new Error(`http-${response.status}`);
  const length = choice.bytes ?? (Number(response.headers.get('content-length')) || 0);
  if (length > MOST_BYTES) throw new Error('too-large');
  const { quota = 0, usage = 0 } = await (deps.estimate ?? (() => navigator.storage.estimate()))();
  if (quota && quota - usage < length * 2) throw new Error('storage-full');

  const handle = await at.getFileHandle(choice.file, { create: true });
  const out = await handle.createWritable();
  try {
    let written = 0;
    const reader = response.body.getReader();
    for (;;) {
      const piece = await reader.read();
      if (piece.done) break;
      written += piece.value.byteLength;
      if (written > MOST_BYTES) throw new Error('too-large');
      // Waiting for the disk here is what holds the network back, so memory stays small.
      await out.write(piece.value as unknown as BufferSource);
    }
    await out.close();
    const bytes = await (await handle.getFile()).arrayBuffer();
    if ((choice.bytes && bytes.byteLength !== choice.bytes) || !isGlb(bytes)) throw new Error('not-the-model');
    const note: Kept = { ...choice, bytes: bytes.byteLength, sha256: await hex(bytes), savedAt: new Date().toISOString() };
    const written2 = await (await at.getFileHandle(`${choice.file}.json`, { create: true })).createWritable();
    await written2.write(JSON.stringify(note));
    await written2.close();
    return bytes;
  } catch (error) {
    await out.abort().catch(() => undefined);
    await at.removeEntry(choice.file).catch(() => undefined);
    throw error;
  }
}

const coming = new Map<string, Promise<ArrayBuffer>>();

export type Found = { ok: true; choice: ModelChoice; bytes: ArrayBuffer; kept: boolean } | { ok: false; why: string };

/** The best model for the words from the first source that can deliver it, from this computer when it is already here. */
export async function findModelFile(wish: ModelWish, deps: Deps = {}): Promise<Found> {
  const at = await (deps.folder ?? browserFolder)();
  let why = 'no source has a model for these words';
  for (const source of deps.sources ?? SOURCES) {
    let choices: ModelChoice[];
    try {
      choices = await source.find(wish);
    } catch {
      why = `${source.name} could not be searched`;
      continue;
    }
    for (const choice of choices) {
      try {
        const saved = await readKept(choice, at);
        if (saved) return { ok: true, choice, bytes: saved, kept: true };
        let waiting = coming.get(choice.file);
        if (!waiting) {
          waiting = download(choice, at, deps).finally(() => coming.delete(choice.file));
          coming.set(choice.file, waiting);
        }
        const bytes = await waiting;
        void globalThis.navigator?.storage?.persist?.().catch(() => undefined);
        return { ok: true, choice, bytes, kept: false };
      } catch (error) {
        // A browser reports a refused cross-site read as a TypeError; the source's other files would be refused too.
        if (error instanceof TypeError) {
          why = `${source.name} does not let a web page download its files`;
          break;
        }
        why = error instanceof Error ? error.message : 'the download failed';
        if (why === 'storage-full') return { ok: false, why };
      }
    }
  }
  return { ok: false, why };
}
