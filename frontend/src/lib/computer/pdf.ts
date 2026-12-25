/**
 * PDFs of the person's computer: read through the helper, worked on in this page by Xroga's own reader and writer, and written beside the
 * original under a new name. Nothing is installed and nothing is uploaded.
 */
import type { ToolAnswer } from './agent';
import { CHUNK_BYTES, toBase64 } from './saveBuild';
import { readPaperRequests } from '@/lib/papers/requests';

type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolAnswer>;
type Work = typeof import('@/lib/papers/make').runPaperRequest;
const PICTURE = /\.(?:png|jpe?g|webp)$/i;

async function bytesOf(path: string, call: Call): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for (let at = 0, more = true; more;) {
    const answer = await call('read', { path, from: at, base64: true });
    if (!answer.ok) throw new Error(answer.error ?? `${path} could not be read.`);
    const piece = answer.result as { base64?: string; next?: number; more?: boolean };
    // A helper from before this read gives text, which would be a damaged file.
    if (typeof piece.base64 !== 'string') throw new Error('The connection on this computer is older than this page and is updating itself. Try again in a minute.');
    parts.push(Uint8Array.from(atob(piece.base64), one => one.charCodeAt(0)));
    if (piece.more && !(piece.next! > at)) throw new Error(`${path} could not be read to its end.`);
    at = piece.next ?? at;
    more = Boolean(piece.more);
  }
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}

export async function pdfTool(args: Record<string, unknown>, call: Call, work?: Work): Promise<ToolAnswer> {
  const given = args.files && typeof args.files === 'object' && !Array.isArray(args.files) ? Object.entries(args.files as Record<string, unknown>) : [];
  const files = given.filter((one): one is [string, string] => /^[FP]\d{1,3}$/i.test(one[0]) && typeof one[1] === 'string' && Boolean(one[1].trim())).map(([id, path]) => [id.toUpperCase(), path] as const);
  if (!files.length || files.length !== given.length) return { ok: false, error: 'pdf needs files: {"F1":"C:\\\\...\\\\a.pdf"}; PDFs are F1, F2..., pictures P1, P2...' };
  const wrong = files.find(([id, path]) => (id[0] === 'F') !== /\.pdf$/i.test(path) || (id[0] === 'P') !== PICTURE.test(path));
  if (wrong) return { ok: false, error: `${wrong[1]} is not a ${wrong[0][0] === 'F' ? 'PDF' : 'png, jpg or webp picture'}.` };
  const jobs = Array.isArray(args.jobs) ? args.jobs : args.job ? [args.job] : [];
  const { requests, refused } = readPaperRequests(`\n\`\`\`xroga-paper\n${JSON.stringify({ files: jobs })}\n\`\`\`\n`);
  if (refused.length || !requests.length) return { ok: false, error: refused.join('; ') || 'pdf needs jobs: a list with one object for each file to make.' };
  const known = new Set(files.map(([id]) => id));
  const missing = requests.flatMap(one => [...(one.job.parts ?? []).map(part => part.file), ...(one.job.stamp ?? []).flatMap(stamp => stamp.picture ?? [])]).find(id => !known.has(id));
  if (missing) return { ok: false, error: `${missing} is used in a job but not named in files.` };
  try {
    const bytes = Object.fromEntries(await Promise.all(files.map(async ([id, path]) => [id, await bytesOf(path, call)] as const)));
    const run = work ?? (await import('@/lib/papers/make')).runPaperRequest;
    const first = files[0]![1], mark = first.includes('\\') ? '\\' : '/', beside = first.slice(0, Math.max(0, first.lastIndexOf(mark)));
    const to = (typeof args.to === 'string' && args.to.trim() ? args.to.trim() : beside).replace(/[\\/]+$/, '');
    const own = new Set(files.map(([, path]) => path.replace(/\//g, '\\').toLowerCase())), made: Record<string, unknown>[] = [];
    for (const request of requests) {
      for (const file of await run(request, bytes)) {
        let path = `${to}${to ? mark : ''}${file.name}`;
        // The original is never written over, also when the wanted name is its own.
        while (own.has(path.replace(/\//g, '\\').toLowerCase())) path = path.replace(/(\.\w+)$/, ' (new)$1');
        own.add(path.replace(/\//g, '\\').toLowerCase());
        const blob = new Blob([file.data]);
        let wrote: ToolAnswer = { ok: false, error: `${file.name} came out empty.` };
        for (let at = 0; at < blob.size; at += CHUNK_BYTES) {
          wrote = await call('write', { path, base64: await toBase64(blob.slice(at, at + CHUNK_BYTES)), ...(at ? { append: true } : {}) });
          if (!wrote.ok) return { ok: false, error: `${wrote.error ?? 'Writing failed'} (${file.name})`, ...(made.length ? { result: { made } } : {}) };
        }
        const size = (wrote.result as { bytes?: number } | undefined)?.bytes;
        if (size !== undefined && size !== blob.size) return { ok: false, error: `${path} was not written whole: ${size} of ${blob.size} bytes.` };
        made.push({ path, bytes: blob.size, ...(file.pages ? { pages: file.pages } : {}), ...(file.notes.length ? { notes: file.notes } : {}) });
      }
    }
    return { ok: true, result: { made } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The PDF work failed.' };
  }
}
