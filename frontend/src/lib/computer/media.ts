/**
 * Video, sound and pictures of the person's computer, looked at and edited by Xroga's own editor in this page: nothing is installed and
 * nothing is uploaded. Results are written beside the original under their own name.
 */
import type { ToolAnswer } from './agent';
import { placeFor, readBlob, writeBlob, type Call } from './fileBytes';
import { readVideoRequests, type VideoRequest } from '@/lib/video/requests';
import type { EditRequest } from '@/lib/video/edits';
import type { MadeFile } from '@/lib/video/render';

const TYPES: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', ts: 'video/mp2t',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif',
};
const typeOf = (path: string) => TYPES[/\.(\w+)$/.exec(path)?.[1]?.toLowerCase() ?? ''];

export interface MediaWork {
  make(edit: EditRequest, files: ReadonlyMap<string, File>, signal?: AbortSignal): Promise<MadeFile[]>;
  look(request: Exclude<VideoRequest, { tool: 'footage' }> | undefined, files: ReadonlyMap<string, File>, signal?: AbortSignal): Promise<{ facts: string[]; image?: string; table?: File }>;
}

/** Clips already brought by this page: the same words again bring the next one. */
const broughtClips = new Set<string>();

export async function mediaTool(args: Record<string, unknown>, call: Call, signal?: AbortSignal, work?: MediaWork): Promise<ToolAnswer> {
  const given = args.files && typeof args.files === 'object' && !Array.isArray(args.files) ? Object.entries(args.files as Record<string, unknown>) : [];
  const named = given.map(([id, path]) => [id.trim().toUpperCase(), typeof path === 'string' ? path.trim() : ''] as const);
  const odd = named.find(([id, path]) => !/^[VP]\d{1,3}$/.test(id) || !path);
  if (odd) return { ok: false, error: `files names videos and sound V1, V2... and pictures P1, P2..., each with its full path; ${odd[0] || 'one entry'} does not fit.` };
  const wrong = named.find(([id, path]) => (typeOf(path)?.startsWith('image/') ?? undefined) !== (id[0] === 'P'));
  if (wrong) return { ok: false, error: typeOf(wrong[1]) ? `${wrong[1]} is ${wrong[0][0] === 'P' ? 'not a picture: name it V' : 'a picture: name it P'} and a number.` : `${wrong[1]} is a kind this editor does not open. Turn it into mp4, wav or png with ffmpeg first, or do the whole job there.` };
  const jobs = Array.isArray(args.jobs) ? args.jobs : args.job ? [args.job] : [];
  // Each job is read by itself, so there is no number of files that is too many.
  const read = [...jobs.map(job => ({ ...(job as object), tool: 'edit' })), ...(args.look && typeof args.look === 'object' ? [args.look] : [])].map(one => readVideoRequests(`\n\`\`\`xroga-video\n${JSON.stringify({ requests: [one] })}\n\`\`\`\n`));
  const refused = read.flatMap(one => one.refused);
  // Every job here is an edit, as set above; designs, speech and splitting are made in the chat and by the engine worker.
  const edits = read.flatMap(one => one.edits).filter((one): one is EditRequest => one.tool === 'edit'), looks = read.flatMap(one => one.requests);
  if (refused.length) return { ok: false, error: refused.join('; ') };
  if (args.look && typeof args.look === 'object' && !looks.length) return { ok: false, error: 'look is one of frames, window, zoom, compare, transcript or watch, with its video and times, or footage with find.' };
  if (!edits.length && !named.length && !looks.some(one => one.tool === 'footage')) return { ok: false, error: 'media needs files, jobs, or both.' };
  const sources = named.map(([, path]) => path), place = placeFor(sources, args.to);
  if (!sources.length && !(typeof args.to === 'string' && args.to.trim())) return { ok: false, error: 'With no files, say in "to" which folder the result goes into.' };
  const made: Record<string, unknown>[] = [];
  try {
    const files = new Map(await Promise.all(named.map(async ([id, path]) => {
      const blob = await readBlob(path, call, typeOf(path));
      return [id, new File([blob], path.split(/[\\/]/).pop()!, { type: typeOf(path) })] as const;
    })));
    const tools = work ?? (await import('./mediaWork')).mediaWork, failed: string[] = [];
    const keep = async (file: File, more: Record<string, unknown> = {}) => {
      const path = place(file.name), problem = await writeBlob(path, file, call);
      if (problem) failed.push(problem); else made.push({ path, bytes: file.size, ...more });
    };
    // Real filmed clips from an open library are saved beside the work, with whose they are.
    const search = looks.find(one => one.tool === 'footage');
    if (search?.tool === 'footage') {
      const { fetchFootage } = await import('@/lib/video/footage'), { clips, missed } = await fetchFootage(search.find, broughtClips, signal, undefined, search.tall);
      for (const { file, clip, words } of clips) await keep(file, { for: words, seconds: Math.round(clip.seconds), size: `${clip.width}x${clip.height}`, credit: clip.credit });
      if (missed.length) failed.push(`No open footage was found for: ${missed.join(', ')}. Try other or simpler words, in English.`);
    }
    const wanted = looks.filter(one => one.tool !== 'footage');
    for (const edit of edits) {
      try {
        for (const one of await tools.make(edit, files, signal)) await keep(one.file, { ...(one.seconds ? { seconds: one.seconds } : {}), ...(one.width ? { size: `${one.width}x${one.height}` } : {}), ...(one.notes.length ? { notes: one.notes } : {}) });
      } catch (error) {
        if (signal?.aborted) throw error;
        failed.push(`${edit.name}: ${error instanceof Error ? error.message : 'it could not be made.'}`);
      }
    }
    // Without a job the files are looked at, as a whole or as asked.
    const seen = wanted.length || (!edits.length && !search) ? await tools.look(wanted[0], files, signal) : undefined;
    if (seen?.table) await keep(seen.table);
    const result = { ...(made.length ? { made } : {}), ...(seen ? { seen: seen.facts } : {}), ...(failed.length && made.length ? { failed } : {}), ...(seen?.image ? { image: seen.image } : {}) };
    return failed.length && (!made.length || edits.length) ? { ok: false, error: failed.join('; '), ...(made.length ? { result } : {}) } : { ok: true, result };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: error instanceof Error ? error.message : 'The media work failed.', ...(made.length ? { result: { made } } : {}) };
  }
}
