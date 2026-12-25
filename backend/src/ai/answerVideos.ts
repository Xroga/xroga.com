/**
 * Real videos for an answer. The writer asks in plain words ("find: words | caption") in a videos block; the server
 * finds published videos with the existing public search and writes their addresses. Nothing is generated or watched.
 * An address the writer wrote is kept only when a search returned that same video.
 */
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { nameTokens } from './pictureMatch.js';

export interface VideoPage { url: string; title: string }

const BLOCK = /(^|\n)([ \t]{0,8})```videos[^\n]*\n([\s\S]*?)\n[ \t]{0,8}```/g;
/** A reader who asks for videos is given at least LEAST of them when that many suitable ones exist, never over SHOWN. */
const ASKED = 10, SHOWN = 10, WANTED_VIDEOS = 8, LEAST = 5, SEARCH_MS = 8_000;
/** Words any video title may carry; they say nothing about what the video is. */
const GENERIC = ['video', 'videos', 'youtube', 'watch', 'official', 'full', 'latest', 'new', 'hd', '4k'];
/** Words that name a kind of video rather than the thing in it. */
const KIND = new Set([...GENERIC, 'review', 'reviews', 'tour']);

export function videoId(address: string): string | undefined {
  try {
    const url = new URL(address);
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    const id = host === 'youtu.be' ? url.pathname.slice(1)
      : host !== 'youtube.com' ? '' : url.pathname === '/watch' ? url.searchParams.get('v') ?? '' : /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1] ?? '';
    return url.protocol === 'https:' && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
  } catch { return undefined; }
}

const words = (text: string) => text.replace(/\s*[-|]\s*YouTube\s*$/i, '').replace(/[\u0000-\u001f\u007f|`<>*{}]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
/** Account, phone and card numbers, addresses and keys are never searched for or put into a link. */
const safe = (query: string) => query.length >= 3 && !containsCredentialSecretText(query) && !/@|https?:|\d[\d\s().-]{6,}\d/i.test(query);

function asked(line: string): { query: string; caption: string } | undefined {
  const found = /^[-*]?\s*find\s*:\s*([^|]+)(?:\|\s*(.*))?$/i.exec(line.trim());
  const query = words(found?.[1] ?? '');
  return found && safe(query) ? { query, caption: words(found[2] ?? '') } : undefined;
}

export function videoQueries(answer: string): string[] {
  const queries = [...answer.matchAll(BLOCK)].flatMap(match => match[3]!.split('\n').flatMap(line => asked(line)?.query ?? []));
  return [...new Set(queries)].slice(0, ASKED);
}

/** Words in a title that show the video presents the thing, rather than only mentioning where something happened. */
const SHOWS = new Set(['review', 'reviews', 'tour', 'walkthrough', 'inside', 'unboxing', 'guide', 'tutorial', 'demo', 'test', 'overview', 'comparison', 'how',
  'course', 'crash', 'learn', 'beginner', 'beginners', 'explained', 'introduction', 'intro', 'lesson', 'masterclass', 'recipe']);

const SCRIPTS = ['Latin', 'Cyrillic', 'Greek', 'Arabic', 'Hebrew', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada',
  'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Myanmar', 'Khmer', 'Georgian', 'Armenian', 'Ethiopic', 'Han', 'Hiragana', 'Katakana', 'Hangul']
  .map(name => new RegExp('\\p{Script=' + name + '}', 'u'));
const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).map(letter => SCRIPTS.findIndex(script => script.test(letter)));

/** What the answer itself shows about its reader: the writing systems and words it uses. Latin is read everywhere. */
function reader(answer: string) {
  const prose = answer.replace(BLOCK, ' ').replace(/https?:\S+/g, ' ');
  const scripts = new Set([0, ...letters(prose)]), words = new Set(nameTokens(prose));
  return {
    reads: (title: string) => { const used = letters(title); return used.filter(script => !scripts.has(script)).length <= used.length / 10; },
    familiar: (title: string) => { const tokens = nameTokens(title); return tokens.filter(token => words.has(token)).length / (tokens.length || 1); },
  };
}

/** How well a video's title answers what was asked: every number, at least half the other words, and better when the
 * title says it reviews, tours or shows the thing. */
function fit(query: string, title: string): number {
  const have = new Set(nameTokens(title));
  const all = nameTokens(query), named = all.filter(token => !KIND.has(token));
  const wanted = named.length ? named : all;
  if (!wanted.length || wanted.some(token => /\d/.test(token) && !have.has(token))) return 0;
  const share = wanted.filter(token => have.has(token)).length / wanted.length;
  if (share < 0.5) return 0;
  const shows = [...have].some(token => SHOWS.has(token));
  const asked = all.filter(token => KIND.has(token)), specific = asked.filter(token => !GENERIC.includes(token));
  // Someone who asked for a review or tour is not given an unrelated clip that merely happened there. A title that only
  // calls itself a video answers nothing more than a plain wish for a video.
  if (asked.length && !shows && (specific.length || !GENERIC.some(token => have.has(token)))) return 0;
  return share + specific.filter(token => have.has(token)).length / 5;
}

/** The words most lines of one block share name its subject: "Supabase" in three Supabase searches. */
function subjectOf(queries: readonly string[]): string[] {
  if (queries.length < 2) return [];
  const lines = queries.map(query => new Set(nameTokens(query).filter(token => !KIND.has(token) && !SHOWS.has(token))));
  return [...new Set(lines.flatMap(line => [...line]))].filter(token => lines.filter(line => line.has(token)).length * 2 > lines.length);
}

export function resolveVideos(answer: string, pages: readonly VideoPage[]): string {
  const videos = new Map<string, string>();
  for (const page of pages) { const id = videoId(page.url); if (id && !videos.has(id)) videos.set(id, words(page.title)); }
  const used = new Set<string>(), by = reader(answer);
  return answer.replace(BLOCK, (_whole, lead: string, indent: string, body: string) => {
    const searches: string[] = [];
    // Words for the priority tags, written by the answer in the reader's language: "tags: first | next".
    const labels = (/^[-*]?\s*tags\s*:\s*(.+)$/im.exec(body)?.[1] ?? '').split('|').map(words).filter(Boolean).slice(0, 2);
    const queries = body.split('\n').flatMap(line => asked(line)?.query ?? []);
    const perLine = Math.max(2, Math.ceil(WANTED_VIDEOS / Math.max(1, queries.length)));
    const subject = subjectOf(queries);
    const about = (title: string) => { const have = new Set(nameTokens(title)); return subject.filter(token => have.has(token)).length * 2 >= subject.length; };
    const ranked = (query: string) => {
      const matching = [...videos].map(([id, title]) => ({ id, title, score: fit(query, title) }))
        .filter(video => video.score > 0 && !used.has(video.id) && about(video.title));
      // A title in a writing system the reader has not used is shown only when nothing readable matches.
      const readable = matching.filter(video => by.reads(video.title));
      return (readable.length ? readable : matching).map(video => ({ ...video, score: video.score + by.familiar(video.title) / 2 }))
        .sort((a, b) => b.score - a.score);
    };
    const priority = (count: number) => count === 1 ? 'first' : 'next';
    // Each video is shown under its own title; words written before it was found could describe another video.
    // The best match found first is the one to watch first.
    const show = (video: { id: string; title: string }) => `https://www.youtube.com/watch?v=${video.id} | ${video.title} | | ${priority(used.add(video.id).size)}`;
    const before = used.size;
    const lines = body.split('\n').flatMap(line => {
      const wanted = asked(line);
      if (!wanted) {
        const [address = '', , caption = ''] = line.split('|').map(part => part.trim());
        const id = videoId(address);
        if (!id || !videos.has(id) || used.has(id) || used.size >= SHOWN) return [];
        used.add(id);
        return [`https://www.youtube.com/watch?v=${id} | ${videos.get(id) || words(caption)} | ${words(caption)} | ${priority(used.size)}`];
      }
      const best = ranked(wanted.query).slice(0, Math.min(perLine, SHOWN - used.size));
      if (best.length) return best.map(show);
      // Nothing matched well enough: the reader gets the search itself, never a wrong video.
      searches.push(`https://www.youtube.com/results?search_query=${encodeURIComponent(wanted.query)} | ${wanted.query} | ${wanted.caption}`);
      return [];
    });
    // Lines that found little are made up from what the other lines' searches returned, one from each in turn.
    for (let added = true; added && used.size - before < LEAST && used.size < SHOWN;) {
      added = false;
      for (const query of queries) {
        const next = used.size - before < LEAST && used.size < SHOWN ? ranked(query).find(video => by.reads(video.title)) : undefined;
        if (next) { lines.push(show(next)); added = true; }
      }
    }
    // Still short: any found video whose title names the whole shared subject is on it, whatever else it is called.
    if (subject.length) {
      const named = [...videos].filter(([id, title]) => { if (used.has(id) || !by.reads(title)) return false; const have = nameTokens(title); return subject.every(token => have.includes(token)) && have.some(token => SHOWS.has(token)); });
      for (const [id, title] of named) {
        if (used.size - before >= LEAST || used.size >= SHOWN) break;
        lines.push(show({ id, title }));
      }
    }
    // One search button stands in only when no video at all was found.
    if (!lines.length && searches[0]) lines.push(searches[0]);
    const tagged = labels.length && lines.some(line => / \| (?:first|next)$/.test(line)) ? [`tags: ${labels.join(' | ')}`, ...lines] : lines;
    return lines.length ? `${lead}${[`\`\`\`videos`, ...tagged, '```'].map(line => indent + line).join('\n')}` : lead;
  });
}

/** Searches for videos as soon as a videos block is finished, so the reader waits little after the last word. */
export function answerVideos(search?: (queries: string[], signal: AbortSignal, found: (pages: VideoPage[]) => void) => Promise<unknown>) {
  const searched = new Set<string>(), pages: VideoPage[] = [], pending: Array<Promise<unknown>> = [];
  const follow = (text: string) => {
    if (!search) return;
    const queries = videoQueries(text).filter(query => !searched.has(query)).slice(0, ASKED - searched.size);
    if (!queries.length) return;
    for (const query of queries) searched.add(query);
    // Each wanted video is searched on its own, so one search's few results never have to serve every line.
    for (const query of queries) pending.push(search([`${query} site:youtube.com`], AbortSignal.timeout(SEARCH_MS), found => pages.push(...found)).catch(() => undefined));
  };
  return {
    follow,
    async finish(answer: string, known: readonly VideoPage[]): Promise<string> {
      follow(answer);
      await Promise.all(pending);
      const resolved = resolveVideos(answer, [...pages, ...known]);
      const count = (text: string) => text.match(/youtube\.com\/watch/g)?.length ?? 0;
      // Counts only, so a short list on the live site can be explained.
      const report = (text: string) => {
        if (videoQueries(answer).length) console.info('[answer-videos]', JSON.stringify({ wished: videoQueries(answer).length,
          found: new Set([...pages, ...known].flatMap(page => videoId(page.url) ?? [])).size, shown: count(text) }));
        return text;
      };
      const wanted = videoQueries(answer).slice(0, LEAST);
      if (!search || !wanted.length || count(resolved) >= LEAST) return report(resolved);
      // Too few: the same wishes are searched once more in other words, then everything found is considered together.
      await Promise.all(wanted.map(query => search([`youtube ${query}`], AbortSignal.timeout(SEARCH_MS), found => pages.push(...found)).catch(() => undefined)));
      return report(resolveVideos(answer, [...pages, ...known]));
    },
  };
}
