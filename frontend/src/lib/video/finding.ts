/** Finds pictures and moments of videos by what they show, by likeness, or as copies of each other, on the person's device. */
import { askLocal, type Picture } from '@/lib/local/ai';
import { keptCollection } from './collections';
import { canvasOf, drawing, openVideo } from './decoder';
import { formatTime } from './analysis';
import { keptPicture } from './pictures';
import type { VideoRequest } from './requests';

export interface Looked { name: string; file: File; /** The moment, in a video. */ at?: number; prints?: Float32Array[]; grey?: Float32Array; shape: number; picture: HTMLCanvasElement }
type Find = Extract<VideoRequest, { tool: 'find' }>;
export const alike = (a: readonly Float32Array[], b: readonly Float32Array[]) => { let best = -1; for (const one of a) for (const other of b) { let sum = 0; for (let i = 0; i < one.length; i += 1) sum += one[i]! * other[i]!; if (sum > best) best = sum; } return best; };
/** 16 by 16 brightness values around their own mean, so light and size make no difference. */
export function greyPrint(data: ArrayLike<number>): Float32Array {
  const out = new Float32Array(data.length / 4); let mean = 0;
  for (let i = 0; i < out.length; i += 1) { out[i] = data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114; mean += out[i]! / out.length; }
  let long = 0; for (let i = 0; i < out.length; i += 1) { out[i]! -= mean; long += out[i]! ** 2; }
  long = Math.sqrt(long) || 1; for (let i = 0; i < out.length; i += 1) out[i]! /= long;
  return out;
}
/** Groups of pictures that are copies of one another, also smaller, recompressed or a little lighter ones. */
export function copies<T extends { grey: Float32Array; shape: number }>(all: readonly T[], near = 0.965): T[][] {
  const groups: T[][] = [];
  for (const one of all) { const group = groups.find(list => Math.abs(Math.log(list[0]!.shape / one.shape)) < 0.03 && alike([list[0]!.grey], [one.grey]) > near); if (group) group.push(one); else groups.push([one]); }
  return groups.filter(group => group.length > 1);
}
/** The best ones, and where the good ones end: likeness is only meaningful next to the best one found. */
export function best<T extends { score: number }>(all: readonly T[], most: number, least: number, near: number): T[] {
  const sorted = [...all].sort((a, b) => b.score - a.score), top = sorted[0]?.score ?? 0;
  return sorted.filter(one => one.score >= least && one.score >= top - near).slice(0, most);
}

const seen = new WeakMap<File, Map<number, Float32Array[]>>();
async function printOf(one: Looked, signal?: AbortSignal): Promise<Float32Array[]> {
  const all = seen.get(one.file) ?? new Map<number, Float32Array[]>(); seen.set(one.file, all);
  const known = all.get(one.at ?? -1);
  if (known) return known;
  const { width, height, data } = drawing(one.picture, true).getImageData(0, 0, one.picture.width, one.picture.height), prints = await askLocal('glance', { image: { width, height, data } satisfies Picture }, { signal });
  all.set(one.at ?? -1, prints);
  return prints;
}
async function small(file: File): Promise<HTMLCanvasElement | undefined> {
  try {
    const bitmap = await createImageBitmap(file), scale = Math.min(1, 320 / Math.min(bitmap.width, bitmap.height)), canvas = canvasOf(bitmap.width * scale, bitmap.height * scale), pen = drawing(canvas, true);
    pen.imageSmoothingQuality = 'high'; pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    return canvas;
  } catch { return undefined; }
}
/** Every picture or moment to look at, opened one after another so that thousands never fill the memory. */
async function* sources(request: Find, fileOf: (id: string) => File | undefined, signal?: AbortSignal): AsyncGenerator<{ one?: Looked; name: string; done: number; of: number }> {
  const files: Array<{ id: string; file: File; name: string }> = [];
  for (const id of request.in) {
    const collection = keptCollection(id);
    if (collection) files.push(...collection.files.map(file => ({ id, file, name: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name })));
    else { const file = fileOf(id) ?? keptPicture(id); if (!file) throw new Error(`${id} is not open on this page any more. Attach it again.`); files.push({ id, file, name: `${id} "${file.name}"` }); }
  }
  for (const [i, { id, file, name }] of files.entries()) {
    signal?.throwIfAborted();
    if (file.type.startsWith('audio/')) continue;
    if (!/^V/i.test(id)) { const picture = await small(file); yield { ...(picture ? { one: { name, file, picture, shape: picture.width / picture.height } } : {}), name, done: i, of: files.length }; continue; }
    const video = await openVideo(file, signal);
    try { const step = Math.max(1, video.duration / 400); for (let at = Math.min(0.2, video.duration / 2); at < video.duration; at += step) { signal?.throwIfAborted(); const picture = await video.frame(at, { longest: 480 }); yield { one: { name: `${id} at ${formatTime(at)}`, file, at, picture, shape: picture.width / picture.height }, name, done: i + at / video.duration, of: files.length }; } } finally { video.close(); }
  }
}

function sheetOf(rows: ReadonlyArray<{ picture: HTMLCanvasElement; label: string }>): HTMLCanvasElement {
  const across = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(rows.length)))), cell = 380, tall = 320, canvas = canvasOf(across * cell, Math.ceil(rows.length / across) * tall), pen = drawing(canvas);
  pen.fillStyle = '#0f172a'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.font = '600 17px system-ui, sans-serif'; pen.textBaseline = 'middle';
  rows.forEach(({ picture, label }, i) => {
    const x = i % across * cell, y = Math.floor(i / across) * tall, scale = Math.min((cell - 12) / picture.width, (tall - 40) / picture.height), w = picture.width * scale, h = picture.height * scale;
    pen.drawImage(picture, x + (cell - w) / 2, y + 6 + (tall - 40 - h) / 2, w, h); pen.fillStyle = '#f8fafc'; pen.fillText(label, x + 10, y + tall - 15, cell - 20);
  });
  return canvas;
}
const jpeg = (canvas: HTMLCanvasElement, name: string) => new Promise<File[]>(done => { canvas.toBlob(blob => done(blob ? [new File([blob], name, { type: 'image/jpeg' })] : []), 'image/jpeg', 0.88); });
const safeName = (value: string) => value.replace(/[\\:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 120);

export async function found(request: Find, help: { fileOf(id: string): File | undefined; keep(file: File): string; signal?: AbortSignal; onProgress?: (text: string) => void }): Promise<{ notes: string[]; pictures: File[]; files: File[] }> {
  const { signal, onProgress, keep } = help, unread: string[] = [], all: Looked[] = [], notes: string[] = [], begun = performance.now(), wanted = request.words ?? request.sort;
  const heads = wanted ? await askLocal('phrase', { texts: wanted.map(text => /^(?:a|an|the|two|three|many|people)\b/i.test(text) ? `a photo of ${text}` : `a photo of ${/s$/.test(text) ? '' : 'a '}${text}`) }, { signal, onProgress: text => onProgress?.(`${text}…`) }) : undefined;
  let like: Float32Array[] | undefined, model: Looked | undefined;
  if (request.like) {
    const file = keptPicture(request.like) ?? help.fileOf(request.like), picture = file && await small(file);
    if (!file || !picture) throw new Error(`${request.like} could not be opened as a picture.`);
    model = { name: request.like, file, picture, shape: 1 }; like = await printOf(model, signal);
  }
  let shown = -1;
  for await (const { one, name, done, of } of sources(request, help.fileOf, signal)) {
    if (!one) { unread.push(name); continue; }
    if (request.copies) { const tiny = canvasOf(16, 16), pen = drawing(tiny, true); pen.imageSmoothingQuality = 'high'; pen.drawImage(one.picture, 0, 0, 16, 16); one.grey = greyPrint(pen.getImageData(0, 0, 16, 16).data); }
    if (heads || like) one.prints = await printOf(one, signal);
    // Only a small copy stays, so a large collection fits into little memory.
    const scale = Math.min(1, 200 / one.picture.width); if (scale < 1) { const less = canvasOf(one.picture.width * scale, one.picture.height * scale); drawing(less).drawImage(one.picture, 0, 0, less.width, less.height); one.picture = less; }
    if (!(model && one.file === model.file && one.at === undefined)) all.push(one);
    const part = done / Math.max(1, of), percent = Math.floor(part * 100);
    if (percent !== shown) { shown = percent; const left = part > 0.02 ? (performance.now() - begun) / 1000 * (1 - part) / part : 0; onProgress?.(`Looking through ${request.in.join(', ')}… ${percent}%${left > 20 ? `, about ${left > 90 ? `${Math.round(left / 60)} minutes` : `${Math.round(left / 10) * 10} seconds`} left` : ''}`); }
  }
  if (!all.length) throw new Error(unread.length ? 'None of these pictures could be opened by this browser.' : 'There is nothing to look through.');
  const pictures: File[] = [], files: File[] = [], video = all.some(one => one.at !== undefined), what = video ? 'moments' : 'pictures';
  const zipped = async (list: ReadonlyArray<{ file: File; path: string }>, name: string) => {
    const bytes = list.reduce((sum, one) => sum + one.file.size, 0);
    if (bytes > 1.2e9) { notes.push(`Together they are ${(bytes / 1e9).toFixed(1)} GB, too much for one ZIP here, so no copy was made.`); return; }
    const { default: Zip } = await import('jszip'), zip = new Zip(), used = new Set<string>();
    for (const { file, path } of list) { let own = path; for (let i = 2; used.has(own.toLowerCase()); i += 1) own = path.replace(/(\.\w+)?$/, ` ${i}$1`); used.add(own.toLowerCase()); zip.file(own, file); }
    files.push(new File([await zip.generateAsync({ type: 'blob', compression: 'STORE' })], `${name}.zip`, { type: 'application/zip' }));
  };
  if (request.copies) {
    const groups = copies(all as Array<Looked & { grey: Float32Array }>), spare = groups.reduce((sum, group) => sum + group.length - 1, 0);
    notes.push(groups.length ? `${groups.length} groups of copies among ${all.length} pictures; ${spare} are spare. ${groups.slice(0, 60).map((group, i) => { const sorted = [...group].sort((a, b) => b.file.size - a.file.size); return `Group ${i + 1}: keep ${sorted[0]!.name} (the largest), copies ${sorted.slice(1).map(one => one.name).join(', ')}`; }).join('; ')}. Nothing was deleted; the person decides.` : `No copies were found among ${all.length} pictures.`);
    if (groups.length) { pictures.push(...await jpeg(sheetOf(groups.slice(0, 8).flatMap((group, i) => group.slice(0, 4).map(one => ({ picture: one.picture, label: `Group ${i + 1}: ${one.file.name}` })))), 'copies.jpg')); files.push(new File([['group,file,bytes', ...groups.flatMap((group, i) => group.map(one => `${i + 1},"${one.name.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}",${one.file.size}`))].join('\r\n')], 'copies.csv', { type: 'text/csv' })); }
  } else if (request.sort && heads) {
    const boxes = request.sort.map(name => ({ name, list: [] as Looked[] }));
    for (const one of all) { const scores = heads.map(head => alike(one.prints!, [head])); boxes[scores.indexOf(Math.max(...scores))]!.list.push(one); }
    notes.push(`${all.length} ${what} sorted by what they show: ${boxes.map(box => `${box.name} ${box.list.length}`).join(', ')}. Each went to the word that fits best, also where none fits well, so a few can be wrong.`);
    pictures.push(...await jpeg(sheetOf(boxes.flatMap(box => box.list.slice(0, 4).map(one => ({ picture: one.picture, label: `${box.name}: ${one.at === undefined ? one.file.name : one.name}` })))), 'sorted.jpg'));
    if (!video) await zipped(boxes.flatMap(box => box.list.map(one => ({ file: one.file, path: `${safeName(box.name)}/${safeName(one.file.name)}` }))), 'sorted photos');
  } else {
    const scored = all.map(one => ({ one, score: heads ? Math.max(...heads.map(head => alike(one.prints!, [head]))) : alike(one.prints!, like!) }));
    let good = best(scored, request.most * (video ? 4 : 1), heads ? 0.2 : 0.6, heads ? 0.05 : 0.2);
    // Neighbouring moments of a video show the same thing; the best of them stands for all.
    if (video) good = good.filter((one, i) => !good.slice(0, i).some(other => other.one.file === one.one.file && Math.abs(other.one.at! - one.one.at!) < 4)).slice(0, request.most);
    const named = good.map(({ one, score }, i) => ({ one, score, label: one.at === undefined ? `${i + 1}. ${keep(one.file)} ${one.file.name}` : `${i + 1}. ${one.name}` }));
    notes.push(named.length ? `Best of ${all.length} ${what} for ${request.words ? `"${request.words.join('" or "')}"` : `likeness to ${request.like}`}, best first: ${named.map(({ label, one, score }) => `${label}${one.at === undefined && one.name !== one.file.name ? ` (${one.name})` : ''} ${score.toFixed(2)}`).join('; ')}. The order is by likeness, and the last ones may not fit: look at the numbered sheet and name only those that truly do. ${video ? '' : 'Their ids can be used for edits.'}` : `Nothing among ${all.length} ${what} fits well enough.`);
    if (named.length) { pictures.push(...await jpeg(sheetOf(named.map(({ one, label }) => ({ picture: one.picture, label }))), 'found.jpg')); if (request.zip && !video) await zipped(named.map(({ one }) => ({ file: one.file, path: safeName(one.file.name) })), 'found photos'); }
  }
  if (unread.length) notes.push(`${unread.length} pictures are of a kind this browser cannot open and were left out: ${unread.slice(0, 10).join(', ')}.`);
  return { notes, pictures, files };
}
