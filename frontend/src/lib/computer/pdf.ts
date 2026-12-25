/**
 * PDFs of the person's computer: read through the helper, worked on in this page by Xroga's own reader and writer, and written beside the
 * original under a new name. Nothing is installed and nothing is uploaded.
 */
import type { ToolAnswer } from './agent';
import { placeFor, readBytes, writeBlob, type Call } from './fileBytes';
import { readPaperRequests } from '@/lib/papers/requests';

type Work = typeof import('@/lib/papers/make').runPaperRequest;
const PICTURE = /\.(?:png|jpe?g|webp)$/i;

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
    const bytes = Object.fromEntries(await Promise.all(files.map(async ([id, path]) => [id, await readBytes(path, call)] as const)));
    const run = work ?? (await import('@/lib/papers/make')).runPaperRequest;
    const place = placeFor(files.map(([, path]) => path), args.to), made: Record<string, unknown>[] = [];
    for (const request of requests) {
      for (const file of await run(request, bytes)) {
        const path = place(file.name), blob = new Blob([file.data]), problem = await writeBlob(path, blob, call);
        if (problem) return { ok: false, error: problem, ...(made.length ? { result: { made } } : {}) };
        made.push({ path, bytes: blob.size, ...(file.pages ? { pages: file.pages } : {}), ...(file.notes.length ? { notes: file.notes } : {}) });
      }
    }
    return { ok: true, result: { made } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The PDF work failed.' };
  }
}
