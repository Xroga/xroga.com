/**
 * Real filmed footage for a video: openly licensed clips of Wikimedia Commons, found by words and downloaded by this browser. No key,
 * no cost, nothing passes through Xroga. Wikipedia's own search is asked because it covers the same files and is reachable on networks
 * where the Commons address is not.
 */
export interface Clip { title: string; seconds: number; width: number; height: number; url: string; credit: string }
type Get = (address: string, init?: RequestInit) => Promise<Response>;

const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&(?:quot|#0?39|nbsp|lt|gt);/g, ' ').replace(/\s+/g, ' ').trim();
/** Licences that allow a changed and commercial use. */
const OPEN = /^(?:public domain|pd\b|cc0|cc by(?:-sa)? \d)/i;
/** A long clip is taken smaller, so it arrives in seconds; it still fills the frame of an ordinary video. */
const heightFor = (seconds: number) => (seconds <= 20 ? 1080 : seconds <= 75 ? 720 : 480);

interface Page { index?: number; title?: string; videoinfo?: Array<{ width?: number; height?: number; duration?: number; size?: number; url?: string; mime?: string;
  extmetadata?: Record<string, { value?: string }>; derivatives?: Array<{ src?: string; type?: string; height?: number; transcodekey?: string }> }> }

/** The library allows only a few requests at a time; one it turns away for that is asked again after the pause it names. */
async function patiently(get: Get, address: string, signal?: AbortSignal): Promise<Response> {
  for (let turn = 1; ; turn += 1) {
    const response = await get(address, { signal });
    if (response.status !== 429 || turn === 4) return response;
    await new Promise((done) => setTimeout(done, Math.min(8, Number(response.headers.get('retry-after')) || turn) * 1_000));
  }
}
const AT_ONCE = 3;
async function fewAtOnce<T, R>(list: readonly T[], work: (one: T, at: number) => Promise<R>): Promise<R[]> {
  const results: R[] = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => { while (next < list.length) { const at = next++; results[at] = await work(list[at]!, at); } }));
  return results;
}

interface Scored { score: number; clip: Clip }
/** Clips for some words. The library wants every word to fit, so words that bring nothing are asked again with fewer of them. */
export async function findClips(words: string, signal?: AbortSignal, get: Get = fetch, tall = false): Promise<Clip[]> {
  const list = words.split(/\s+/).filter(Boolean), found: Scored[] = [];
  for (let count = list.length; count > 0; count = count > 2 ? 2 : count - 1) {
    for (const clip of await search(list.slice(0, count).join(' '), words, signal, get, tall)) if (!found.some((one) => one.clip.url === clip.clip.url)) found.push(clip);
    if (found.filter((one) => one.score > 0).length >= 3) break;
  }
  return found.sort((a, b) => b.score - a.score).map((one) => one.clip);
}

/** Clips for one search, the best first. `tall` is for a film that stands upright, as on a phone. */
async function search(words: string, wanted: string, signal: AbortSignal | undefined, get: Get, tall: boolean): Promise<Scored[]> {
  const query = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '30', gsrsearch: `filetype:video ${words}`,
    prop: 'videoinfo', viprop: 'url|size|mime|extmetadata|derivatives', viextmetadatafilter: 'LicenseShortName|Artist' });
  const response = await patiently(get, `https://en.wikipedia.org/w/api.php?${query}`, signal);
  if (!response.ok) throw new Error(`The footage library answered ${response.status}.`);
  const pages = Object.values(((await response.json()) as { query?: { pages?: Record<string, Page> } }).query?.pages ?? {});
  const asked = wanted.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2).map((word) => (word.length > 4 ? word.replace(/s$/, '') : word));
  return pages.flatMap((page) => {
    const info = page.videoinfo?.[0], licence = plain(info?.extmetadata?.LicenseShortName?.value ?? '');
    const seconds = info?.duration ?? 0, width = info?.width ?? 0, height = info?.height ?? 0;
    if (!info || !OPEN.test(licence) || seconds < 2 || !width || !height) return [];
    const most = heightFor(seconds), copies = (info.derivatives ?? []).flatMap((one) => {
      const tall = Number(/^(\d+)p\.vp9\.webm$/.exec(one.transcodekey ?? '')?.[1]);
      return one.src && tall && tall <= most ? [{ src: one.src, tall }] : [];
    }).sort((a, b) => b.tall - a.tall);
    // The uploaded file itself, when it is small and of a kind every browser reads.
    const url = copies[0]?.src ?? ((info.size ?? Infinity) < 40_000_000 && /webm|mp4/.test(info.mime ?? '') ? info.url : undefined);
    if (!url?.startsWith('https://upload.wikimedia.org/')) return [];
    const title = (page.title ?? '').replace(/^File:/, '').replace(/\.\w{2,4}$/, ''), named = title.toLowerCase();
    // The search looks at long descriptions too: a clip whose own title names the thing shows it far more often.
    const hits = asked.filter((word) => named.includes(word)).length;
    // The first word is what the clip is of; the others are what it does and where.
    const score = hits * 3 + (asked[0] && named.includes(asked[0]) ? 6 : 0) + (hits / Math.max(1, named.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length)) * 4 + (Math.min(width, height) >= 720 ? 2 : Math.min(width, height) >= 480 ? 1 : 0) + (tall === height > width ? 2 : 0) + (seconds <= 120 ? 1 : seconds > 240 ? -12 : 0) - (page.index ?? 30) / 15;
    // Found only by its description: such a clip is about something else far more often than not.
    if (!hits) return [];
    const by = plain(info.extmetadata?.Artist?.value ?? '').slice(0, 80);
    return [{ score, clip: { title, seconds, width, height, url, credit: `“${title}”${by ? ` by ${by}` : ''}, ${licence}, Wikimedia Commons` } }];
  });
}

/** What was already given for some words, so asking again brings the next clip. */
export type Given = Set<string>;
export interface Found { file: File; clip: Clip; words: string }

/** One clip for each search, downloaded at the same time. A search that brings nothing is said, not waited for. */
export async function fetchFootage(searches: readonly string[], given: Given, signal?: AbortSignal, get: Get = fetch, tall = false, onClip?: (one: Found) => void): Promise<{ clips: Found[]; missed: string[] }> {
  const missed: string[] = [];
  const found = await fewAtOnce(searches, async (words) => { try { return await findClips(words, signal, get, tall); } catch (error) { if (signal?.aborted) throw error; return []; } });
  // Chosen one after another, so two searches never bring the same clip.
  const chosen = found.map((list) => { const rest = list.filter((clip) => !given.has(clip.url)).slice(0, 3); if (rest[0]) given.add(rest[0].url); return rest; });
  const clips = await fewAtOnce(chosen, async (list, at) => {
    for (const clip of list) {
      try {
        const response = await patiently(get, clip.url, signal);
        if (!response.ok) continue;
        given.add(clip.url);
        const one: Found = { words: searches[at]!, clip, file: new File([await response.blob()], `${clip.title.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80).trim() || 'clip'}.webm`, { type: 'video/webm' }) };
        onClip?.(one);
        return [one];
      } catch (error) { if (signal?.aborted) throw error; }
    }
    missed.push(searches[at]!);
    return [];
  });
  return { clips: clips.flat(), missed };
}
