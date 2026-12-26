/**
 * Real filmed clips and photos for a film: free to use, from Wikimedia Commons, found by plain words. The words are the only
 * thing sent. Only works that ask for nothing or for a credit are offered, so a finished film stays the person's own.
 */
import type { VideoRequest } from './requests';

type Ask = Extract<VideoRequest, { tool: 'footage' }>;
export interface Clip { name: string; title: string; address: string; seconds?: number; width: number; height: number; licence: string; by: string; page: string; thumbnail?: string }

/** The three hosts everything comes from; an address anywhere else is not used. */
export const FOOTAGE_HOSTS = ['en.wikipedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org'];
const LIMIT = 1080, HEAVY = 160 * 1024 * 1024;
const plain = (value: unknown, most = 120) => typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/&(?:amp|#0?38);/g, '&').replace(/&[#\w]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '';
const own = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return;
  try { const url = new URL(value); if (url.protocol !== 'https:' || !FOOTAGE_HOSTS.includes(url.hostname)) return; url.search = ''; return url.href; } catch { return; }
};
/** Free of conditions, or only a credit. Share-alike, non-commercial and no-changes works would bind the person's film. */
export const freeToUse = (licence: string) => /^(?:public domain|pd\b|cc0|cc[ -]by[ -]\d)/i.test(licence.trim()) && !/\b(?:sa|nc|nd)\b/i.test(licence);

interface Found { title?: unknown; index?: number; videoinfo?: Array<Record<string, unknown>>; imageinfo?: Array<Record<string, unknown>> }
/** One search result as a clip, or nothing when it may not or cannot be used. */
export function clipOf(page: Found, kind: Ask['kind']): Omit<Clip, 'name'> | undefined {
  const info = page.videoinfo?.[0] ?? page.imageinfo?.[0], told = (info?.extmetadata ?? {}) as Record<string, { value?: unknown }>;
  const licence = plain(told.LicenseShortName?.value, 40), width = Number(info?.width), height = Number(info?.height), seconds = Number(info?.duration) || 0;
  if (!info || !freeToUse(licence) || !(Math.max(width, height) >= 640)) return;
  const base = { title: plain(page.title, 160).replace(/^File:/, '').replace(/\.\w+$/, ''), licence, by: [told.Attribution?.value, told.Artist?.value].map(one => plain(one)).find(one => /\p{L}{2}/u.test(one)) ?? '', page: String(info.descriptionurl ?? '').startsWith('https://commons.wikimedia.org/') ? String(info.descriptionurl) : 'https://commons.wikimedia.org/' };
  const thumbnail = own(info.thumburl);
  if (kind === 'photo') {
    const address = width > 2560 ? thumbnail : own(info.url);
    return /^image\/(?:jpeg|png|webp)$/.test(String(info.mime)) && address ? { ...base, address, width, height, ...(thumbnail ? { thumbnail } : {}) } : undefined;
  }
  if (seconds < 2) return;
  // The largest written-out copy up to full HD that is not needlessly heavy; every one opens in every browser with WebM.
  const copies = (Array.isArray(info.derivatives) ? info.derivatives as Array<Record<string, unknown>> : [])
    .flatMap(one => { const address = own(one.src), high = Number(one.height), wide = Number(one.width); return address && /webm/.test(String(one.type)) && high > 0 && Math.min(high, wide || high) <= LIMIT ? [{ address, high, wide: wide || Math.round(high * width / height), size: Number(one.bandwidth) * seconds / 8 || 0 }] : []; })
    .sort((a, b) => b.high - a.high);
  const best = copies.find(one => one.size <= HEAVY) ?? copies.at(-1);
  return best ? { ...base, address: best.address, seconds, width: best.wide, height: best.high, ...(thumbnail ? { thumbnail } : {}) } : undefined;
}

const known = new Map<string, Clip>();
export const footageClip = (name: string): Clip | undefined => known.get(name.toLowerCase());
/** A clip of this page as a file name of its own; the same clip keeps its name. */
function named(clip: Omit<Clip, 'name'>, words: string, kind: Ask['kind']): Clip {
  for (const one of known.values()) if (one.address === clip.address) return one;
  const stem = words.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'clip', ending = kind === 'photo' ? /\.(png|webp)(?:$|\.)/i.exec(clip.address)?.[1]?.toLowerCase() ?? 'jpg' : 'webm';
  let count = 1; while (known.has(`${stem}-${count}.${ending}`.toLowerCase())) count += 1;
  const made = { ...clip, name: `${stem}-${count}.${ending}` };
  known.set(made.name.toLowerCase(), made);
  return made;
}

/** Clear, short, wide clips first; close to the library's own order otherwise. Research recordings are rarely what a film wants. */
export const rankOf = (clip: Omit<Clip, 'name'>, place: number, kind: Ask['kind']) => place + (Math.min(clip.width, clip.height) < 700 ? 8 : 0) + (kind === 'video' ? ((clip.seconds ?? 0) > 600 ? 10 : 0) + (clip.height > clip.width ? 4 : 0) + ((clip.seconds ?? 0) < 4 ? 4 : 0) : 0) + (/\bpone\b|\bsrep\d|\bS\d{3}\b/.test(clip.title) ? 20 : 0);

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done, stop) => { const end = () => { clearTimeout(timer); stop(new DOMException('Stopped.', 'AbortError')); }, timer = setTimeout(() => { signal?.removeEventListener('abort', end); done(); }, ms); signal?.addEventListener('abort', end, { once: true }); if (signal?.aborted) end(); });
/** The library answers a few searches at a time and says when it wants to be left alone for a moment. */
async function asked(address: string, signal?: AbortSignal): Promise<Response> {
  for (const wait of [2_000, 5_000, 10_000, 20_000, 0]) {
    const reply = await fetch(address, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if ((reply.status !== 429 && reply.status < 500) || !wait) return reply;
    await pause(wait, signal);
  }
  throw new Error('the free film library did not answer');
}

async function search(words: string, kind: Ask['kind'], most: number, signal?: AbortSignal): Promise<Clip[]> {
  const photo = kind === 'photo', query = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `filetype:${photo ? 'bitmap' : 'video'} ${words}`, gsrnamespace: '6', gsrlimit: '50', format: 'json', formatversion: '2', origin: '*',
    ...(photo ? { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1920', iiextmetadatafilter: 'LicenseShortName|Artist|Attribution' } : { prop: 'videoinfo', viprop: 'url|size|mime|extmetadata|derivatives', viurlwidth: '320', viextmetadatafilter: 'LicenseShortName|Artist|Attribution' }) });
  const pages = new Map<string, Found>();
  // A long result comes in parts: the first names every find, the later ones bring what is still missing of them.
  for (let part = 0; part < 4; part += 1) {
    const reply = await asked(`https://en.wikipedia.org/w/api.php?${query}`, signal);
    if (!reply.ok) throw new Error('the free film library did not answer');
    const found = await reply.json() as { query?: { pages?: Found[] }; continue?: Record<string, string> };
    for (const page of found.query?.pages ?? []) pages.set(String(page.title), { ...pages.get(String(page.title)), ...page });
    const usable = [...pages.values()].filter(page => clipOf(page, kind)).length;
    if (!found.continue || usable >= most * 3) break;
    for (const [key, value] of Object.entries(found.continue)) query.set(key, value);
    if (found.continue.gsroffset) break;
  }
  const seen = new Set<string>();
  return [...pages.values()].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap(page => clipOf(page, kind) ?? []).map((clip, i) => ({ clip, rank: rankOf(clip, i, kind) })).sort((a, b) => a.rank - b.rank).map(one => one.clip).filter(clip => !seen.has(clip.address) && seen.add(clip.address)).slice(0, most).map(clip => named(clip, words, kind));
}

/** What was found for each wish, as notes and one picture of all of it to choose from. */
export async function findFootage(request: Ask, signal?: AbortSignal): Promise<{ notes: string[]; pictures: File[] }> {
  const all: Array<{ words: string; clips: Clip[]; why: string }> = [], waiting = request.find.map((words, i) => ({ words, i }));
  await Promise.all([0, 1, 2].map(async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const { words, i } = next;
      all[i] = await search(words, request.kind, request.most, signal).then(clips => ({ words, clips, why: '' }), (error: unknown) => { if (signal?.aborted) throw error; return { words, clips: [], why: error instanceof Error ? error.message : 'the search failed' }; });
    }
  }));
  const what = request.kind === 'photo' ? 'photos' : 'clips', clips = [...new Set(all.flatMap(one => one.clips))];
  const notes = all.map(({ words, clips: list, why }) => list.length
    ? `Free real ${what} for "${words}": ${list.map(clip => `@${clip.name} "${clip.title}"${clip.seconds ? `, ${clip.seconds.toFixed(0)} seconds` : ''}, ${clip.width}x${clip.height}, ${clip.licence}`).join('; ')}.`
    : `No free real ${what} for "${words}"${why ? ` (${why})` : ''}: try a shorter or more common English word, or ${request.kind === 'photo' ? 'clips' : 'photos'}.`);
  if (!clips.length) return { notes, pictures: [] };
  const { canvasOf, drawing } = await import('./decoder'), WIDE = 320, HIGH = 180, LINE = 26, across = Math.min(4, clips.length);
  const shots = await Promise.all(clips.slice(0, 48).map(async clip => { try { const reply = clip.thumbnail && await fetch(clip.thumbnail, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); return reply && reply.ok ? await createImageBitmap(await reply.blob()) : undefined; } catch { if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError'); return undefined; } }));
  const pictures: File[] = [];
  for (let from = 0; from < shots.length; from += 24) {
    const part = shots.slice(from, from + 24), sheet = canvasOf(across * WIDE, Math.ceil(part.length / across) * (HIGH + LINE)), pen = drawing(sheet);
    pen.fillStyle = '#111'; pen.fillRect(0, 0, sheet.width, sheet.height); pen.font = '15px sans-serif'; pen.textBaseline = 'middle';
    part.forEach((shot, i) => {
      const x = (i % across) * WIDE, y = Math.floor(i / across) * (HIGH + LINE);
      if (shot) { const scale = Math.min(WIDE / shot.width, HIGH / shot.height); pen.drawImage(shot, x + (WIDE - shot.width * scale) / 2, y + (HIGH - shot.height * scale) / 2, shot.width * scale, shot.height * scale); shot.close(); }
      pen.fillStyle = '#fff'; pen.fillText(`@${clips[from + i]!.name}`, x + 6, y + HIGH + LINE / 2, WIDE - 12);
    });
    const blob = await new Promise<Blob | null>(done => { sheet.toBlob(done, 'image/jpeg', 0.82); });
    if (blob) pictures.push(new File([blob], `real footage ${from / 24 + 1}.jpg`, { type: 'image/jpeg' }));
  }
  return { notes: [...notes, 'Each picture shows one moment of its clip. Use only those that truly show what is wanted, by their @name.'], pictures };
}

/** Where a clip is read from piece by piece, so a few seconds of a long clip cost a few seconds of loading. */
const remote = new WeakMap<File, string>();
export const footageAddress = (file: File): string | undefined => remote.get(file);
/** The clip as a file. `whole` is for work that needs all of it, such as listening. */
export async function footageFile(clip: Clip, whole: boolean, signal?: AbortSignal): Promise<File> {
  const photo = !clip.seconds;
  if (!photo && !whole) { const file = new File([], clip.name, { type: 'video/webm', lastModified: 0 }); remote.set(file, clip.address); return file; }
  const reply = await fetch(clip.address, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!reply.ok) throw new Error(`${clip.name} could not be loaded from the free library`);
  return new File([await reply.blob()], clip.name, { type: photo ? reply.headers.get('content-type')?.split(';')[0] ?? 'image/jpeg' : 'video/webm', lastModified: 0 });
}
/** The credit some of the used works ask for. */
export const creditOf = (clips: readonly Clip[]): string[] => clips.length ? [`Real footage from Wikimedia Commons. Keep this credit where the film is published: ${clips.map(clip => `"${clip.title}" ${clip.by ? `by ${clip.by}` : `from ${clip.page}`} (${clip.licence})`).join('; ')}.`] : [];
/** The names of found clips an answer uses. */
export const footageUsed = (edit: unknown): Clip[] => [...new Set([...JSON.stringify(edit).matchAll(/@([^"@]{1,90}?\.(?:webm|jpe?g|png|webp))/gi)].flatMap(found => footageClip(found[1]!) ?? []))];
