/**
 * The media engine as a worker of the lead agent, in the same form as its build worker: the lead sends the requests chat
 * uses (edit, design, picture, code, speak, split, and the ones that look at a video), and reads back what was made.
 * Ready to be called; the computer agent's own code decides when. See docs/xroga/COMPUTER_AGENT_MEDIA_HANDOVER.md.
 */
import type { MadeCard } from './made';
import { keepPicture } from './pictures';
import { readVideoRequests } from './requests';
import { isMediaText, takenIn } from './texts';

export type MediaAnswer = { ok: true; result: Record<string, unknown> } | { ok: false; error: string };
export interface MediaLink {
  /** A file of the person's computer, by path. Without it, `files` is refused in plain words. */
  read?(path: string, signal: AbortSignal): Promise<File>;
  /** Writes a piece of a file: `write {path, base64, append?}` of the local helper, with its own approval. */
  write?(args: { path: string; base64: string; append?: true }): Promise<{ ok: boolean; error?: string }>;
  /** Told what was made, so the answer can show it with its player and download button. */
  onMade?(cards: MadeCard[]): void;
  onProgress?(text: string): void;
}
export interface MediaEngine {
  add(files: File[]): Promise<Array<{ id: string; name: string }>>;
  look(requests: ReturnType<typeof readVideoRequests>['requests'], signal: AbortSignal): Promise<{ notes: string[]; files: MadeCard[] }>;
  make(edits: ReturnType<typeof readVideoRequests>['edits'], onProgress: ((text: string) => void) | undefined, signal: AbortSignal): Promise<{ files: MadeCard[]; failed: string[] }>;
  fileOf(id: string): File | undefined;
}

/** The engine of this browser, loaded when the first media job comes. */
async function ownEngine(): Promise<MediaEngine> {
  const [{ videoSession, settled, lookCloser, makeFiles }, { madeFile }] = await Promise.all([import('./workspace'), import('./made')]);
  return {
    async add(files) {
      const out: Array<{ id: string; name: string }> = [];
      for (const file of files) {
        if (isMediaText(file)) { await takenIn(file); out.push({ id: file.name, name: file.name }); }
        else if (file.type.startsWith('image/')) out.push({ id: keepPicture(file), name: file.name });
        else out.push(...(await videoSession.add([file])).map((one) => ({ id: one.id, name: file.name })));
      }
      await settled(out.map((one) => one.id).filter((id) => /^V\d+$/.test(id)));
      return out;
    },
    look: (requests, signal) => lookCloser(requests, signal), make: makeFiles, fileOf: madeFile,
  };
}

const PIECE = 3_000_000;
async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** `{files?: [paths], requests: [...], save_to?: folder}`. Nothing is written to the computer unless `save_to` says where. */
export async function runMediaTool(args: Record<string, unknown>, link: MediaLink, signal: AbortSignal, engine?: MediaEngine): Promise<MediaAnswer> {
  const paths = Array.isArray(args.files) ? args.files.map(String).filter(Boolean).slice(0, 20) : [], folder = String(args.save_to ?? '').trim().replace(/[\\/]+$/, '');
  if (paths.length && !link.read) return { ok: false, error: 'Files of this computer cannot be opened for media work here yet. Ask the person to attach them to the chat.' };
  if (folder && !link.write) return { ok: false, error: 'No computer is connected to save the files on. Leave save_to out: they can be downloaded from the answer.' };
  const { requests, edits, refused } = readVideoRequests('```xroga-video\n' + JSON.stringify({ requests: args.requests ?? [] }) + '\n```');
  if (!requests.length && !edits.length && !paths.length) return { ok: false, error: refused.join('; ') || 'Say what to make: media needs {requests}.' };
  signal.throwIfAborted();
  const own = engine ?? await ownEngine();
  const opened: Array<{ id: string; name: string; path: string }> = [];
  for (const path of paths) {
    try { opened.push(...(await own.add([await link.read!(path, signal)])).map((one) => ({ ...one, path }))); }
    catch (error) { signal.throwIfAborted(); return { ok: false, error: `${path} could not be opened: ${error instanceof Error ? error.message : 'unknown reason'}` }; }
  }
  const seen = requests.length ? await own.look(requests, signal) : { notes: [], files: [] };
  const made = edits.length ? await own.make(edits, link.onProgress, signal) : { files: [], failed: [] };
  signal.throwIfAborted();
  const cards = [...seen.files, ...made.files], failed = [...refused, ...made.failed];
  if (cards.length) link.onMade?.(cards);
  const saved: string[] = [];
  if (folder) for (const card of cards) {
    const file = own.fileOf(card.id);
    if (!file) { failed.push(`${card.name}: it is no longer in this page, so it was not saved`); continue; }
    const path = `${folder}${/\\|^[a-z]:/i.test(folder) ? '\\' : '/'}${card.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')}`;
    let problem = '';
    for (let at = 0; at < Math.max(1, file.size) && !problem; at += PIECE) {
      signal.throwIfAborted();
      const wrote = await link.write!({ path, base64: await base64(file.slice(at, at + PIECE)), ...(at ? { append: true as const } : {}) });
      if (!wrote.ok) problem = wrote.error || 'it could not be written';
    }
    if (problem) failed.push(`${card.name}: made, but not saved to ${path}: ${problem}`); else saved.push(path);
  }
  const result = {
    ...(opened.length ? { opened: opened.map(({ id, name, path }) => ({ id, name, path })) } : {}),
    made: cards.map(({ name, type, size, seconds, width, height, videoId, pictureId, designId, notes }) => ({ name, type, bytes: size, ...(seconds ? { seconds } : {}), ...(width ? { width, height } : {}), ...(videoId ?? pictureId ? { id: videoId ?? pictureId } : {}), ...(designId ? { design: designId } : {}), ...(notes?.length ? { notes } : {}) })),
    ...(seen.notes.length ? { found: seen.notes } : {}), ...(saved.length ? { saved } : {}), ...(failed.length ? { failed } : {}),
  };
  // Work that was asked for and gave nothing is not a success.
  return failed.length && !cards.length && !seen.notes.length ? { ok: false, error: failed.join('; ') } : { ok: true, result };
}
