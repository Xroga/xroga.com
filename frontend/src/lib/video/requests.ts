/**
 * The inspection requests an answer may make, read strictly. The text comes from a model that has
 * just looked at untrusted video, so every value is checked and bounded here; a request can only
 * ever read frames or speech of a video the user attached in this conversation.
 */
import { readDesignRequest, type DesignRequest } from '@/lib/design/design';
import { parseTime } from './analysis';
import { readEdit, type EditRequest } from './edits';
import { videoLimits } from './limits';
import { readPlaces, type WatchAsk } from './watch';

export type Region = [x: number, y: number, width: number, height: number];
export type VideoRequest =
  | { tool: 'frames'; video: string; at: number[] }
  | { tool: 'window'; video: string; start: number; end: number; fps?: number; region?: Region }
  | { tool: 'zoom'; video: string; at: number; region: Region }
  | { tool: 'compare'; a: { video: string; at: number }; b: { video: string; at: number } }
  | { tool: 'transcript'; video: string; query?: string; lines?: boolean; /** Who says what, by voice only. */ speakers?: boolean }
  /** Looks through photo collections, pictures and videos: by words, by likeness, for copies, or into named groups. */
  | { tool: 'find'; in: string[]; words?: string[]; like?: string; copies?: boolean; sort?: string[]; most: number; zip: boolean }
  /** Real filmed clips from an open library, one for each search. */
  | { tool: 'footage'; find: string[]; tall?: true }
  /** Finds things, people, codes, distances or speakers with a model on the person's device. */
  | { tool: 'see'; video: string; at: number; /** How long a movement is watched for repetitions. */ end?: number; want: SeeKind[]; /** Markers: the black edge in any unit, and the lengths wanted between two points of the picture. */ side?: number; unit?: string; measure?: Array<[number, number, number, number]> }
  /** Counts and follows what moves in front of a camera that stands still. */
  /** What kind of file it is, and how loud. */
  | { tool: 'info'; video: string }
  | { tool: 'watch'; video: string; start?: number; end?: number; line?: [number, number, number, number]; region?: Region; areas?: WatchAsk['areas']; lines?: WatchAsk['lines']; scale?: WatchAsk['scale'] };

export const SEE = ['objects', 'codes', 'pose', 'depth', 'speakers', 'reps', 'markers'] as const;
export type SeeKind = typeof SEE[number];
/** Words read aloud, and a song taken apart; both end as sound files. */
export interface SpeakRequest { tool: 'speak'; name: string; text: string; language: string; voice: string; speed: number; /** Several speakers, or words said at their own times, as a translation of a video needs. */ lines?: Array<{ text: string; voice: string; language: string; start?: number; end?: number }> }
export interface SplitRequest { tool: 'split'; name: string; video: string; want: 'voice' | 'music' | 'all' }
/** A camera watched live on this page; it becomes a card with a start button, never something that starts by itself. */
export interface CameraRequest { tool: 'camera'; name: string; want: string[]; areas?: WatchAsk['areas']; lines?: WatchAsk['lines']; source: 'camera' | 'screen'; sound: boolean }
export type MakeRequest = EditRequest | DesignRequest | SpeakRequest | SplitRequest | CameraRequest;
/** The person's own voice, given live on this page. */
export const OWN_VOICE = 'ME';
export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
export const SPOKEN = ['en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'];
/** A file made by an earlier request of the same answer, by its name: a sound or video counts as V, a picture as P. */
export const madeName = (value: string): string | undefined => { const name = /^@([^\n"]{1,90}\.(\w{2,4}))$/.exec(value.trim()); return name ? `${/^(?:png|jpe?g|webp|svg)$/i.test(name[2]!) ? 'P' : 'V'}@${name[1]}` : undefined; };

const BLOCK = /(?:^|\n)[ \t]*(`{3,}|~{3,})[ \t]*xroga-video[^\n]*\n([\s\S]*?)(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/g;
const idOf = (value: unknown, kind: RegExp) => typeof value === 'string' && kind.test(value.trim()) ? value.trim().toUpperCase() : undefined;
const videoId = (value: unknown) => idOf(value, /^V\d{1,3}$/i);

function region(value: unknown): Region | undefined {
  if (!Array.isArray(value) || value.length !== 4 || value.some(part => typeof part !== 'number' || !Number.isFinite(part))) return;
  const [x, y, width, height] = value as Region;
  if (x < 0 || y < 0 || x >= 1 || y >= 1 || width <= 0 || height <= 0) return;
  return [x, y, Math.max(0.02, Math.min(width, 1 - x)), Math.max(0.02, Math.min(height, 1 - y))];
}

/** Sounds to make, or why not. */
function readSound(item: Record<string, unknown>): SpeakRequest | SplitRequest | string {
  const given = typeof item.name === 'string' ? item.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) : '', stem = given.replace(/\.\w{2,4}$/, ''), kind = /\.(wav|ogg|m4a|mp3|flac)$/i.exec(given)?.[1]?.toLowerCase() ?? 'm4a';
  if (item.tool === 'split') {
    const video = videoId(item.video);
    return video ? { tool: 'split', name: `${stem || 'song'}.${kind}`, video, want: item.want === 'voice' || item.want === 'music' ? item.want : 'all' } : 'to take a song apart, give the id of an attached recording, such as V1';
  }
  const tongue = (value: unknown, other: string) => typeof value === 'string' ? value.toLowerCase().slice(0, 2) : other, voiceOf = (value: unknown, other: string) => String(value).toUpperCase() === OWN_VOICE ? OWN_VOICE : VOICES.find(voice => voice === String(value).toUpperCase()) ?? other, language = tongue(item.language, 'en'), main = voiceOf(item.voice, 'F1');
  const lines = (Array.isArray(item.lines) ? item.lines as Record<string, unknown>[] : []).flatMap(line => typeof line?.text === 'string' && line.text.trim() ? [{ text: line.text.trim(), voice: voiceOf(line.voice, main), language: tongue(line.language, language), ...(parseTime(line.start) === undefined ? {} : { start: parseTime(line.start)! }), ...(parseTime(line.end) === undefined ? {} : { end: parseTime(line.end)! }) }] : []);
  const text = lines.length ? lines.map(line => line.text).join('\n') : typeof item.text === 'string' ? item.text.trim() : '', strange = lines.find(line => !SPOKEN.includes(line.language));
  if (strange) return `text can be read aloud in ${SPOKEN.join(', ')}, not in ${strange.language}`;
  if (!text) return 'there are no words to read aloud';
  if (text.length > 12_000) return 'up to 12,000 characters can be read aloud at a time';
  if (!SPOKEN.includes(language)) return `text can be read aloud in ${SPOKEN.join(', ')}, not in ${language}`;
  return { tool: 'speak', name: `${stem || 'voice'}.${kind}`, text, language, voice: main, speed: typeof item.speed === 'number' ? Math.max(0.7, Math.min(1.6, item.speed)) : 1, ...(lines.length ? { lines } : {}) };
}

/** A live watch, or why it cannot be read. */
function readCamera(item: Record<string, unknown>): CameraRequest | string {
  const places = readPlaces(item, region);
  if (typeof places === 'string') return places;
  const want = (Array.isArray(item.want) ? item.want : [item.want ?? 'person']).flatMap(one => typeof one === 'string' && one.trim() ? [one.trim().toLowerCase().slice(0, 30)] : []).slice(0, 8);
  const { areas, lines, line, region: area } = places as Pick<WatchAsk, 'areas' | 'lines' | 'line' | 'region'>;
  const all = [...(areas ?? []), ...(area ? [{ name: 'Area', region: area }] : [])], doors = [...(lines ?? []), ...(line ? [{ name: 'Line', line }] : [])];
  return { tool: 'camera', name: (typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '') || 'Camera watch', want: want.length ? want : ['person'], source: item.source === 'screen' ? 'screen' : 'camera', sound: item.sound !== false, ...(all.length ? { areas: all } : {}), ...(doors.length ? { lines: doors } : {}) };
}
const textsOf = (value: unknown, most: number) => (Array.isArray(value) ? value : value === undefined ? [] : [value]).flatMap(one => typeof one === 'string' && one.trim() ? [one.trim().slice(0, 200)] : []).slice(0, most);

function one(value: unknown): VideoRequest | undefined {
  if (!value || typeof value !== 'object') return;
  const item = value as Record<string, unknown>, video = videoId(item.video);
  if (item.tool === 'find') {
    const where = textsOf(item.in ?? item.video ?? item.picture, 200).flatMap(id => /^[CPV]\d{1,4}$/i.test(id) ? [id.toUpperCase()] : []), words = textsOf(item.words, 6), sort = textsOf(item.sort, 20), like = idOf(item.like, /^P\d{1,4}$/i), copies = item.copies === true || item.duplicates === true;
    return where.length && (words.length || sort.length > 1 || like || copies) ? { tool: 'find', in: where, ...(copies ? { copies } : sort.length > 1 ? { sort } : like ? { like } : { words }), most: typeof item.most === 'number' ? Math.max(1, Math.min(40, Math.round(item.most))) : 12, zip: item.zip === true } : undefined;
  }
  if (item.tool === 'footage') {
    const find = (Array.isArray(item.find) ? item.find : [item.find]).flatMap(words => typeof words === 'string' && words.trim() ? [words.trim().slice(0, 120)] : []);
    return find.length ? { tool: 'footage', find: [...new Set(find)].slice(0, videoLimits.clipsPerRequest), ...(item.tall === true ? { tall: true as const } : {}) } : undefined;
  }
  if (item.tool === 'see') {
    const of = idOf(item.video ?? item.picture, /^[VP]\d{1,3}$/i), asked = Array.isArray(item.want) ? item.want : [item.want], want = SEE.filter(kind => asked.includes(kind));
    return of && want.length ? { tool: 'see', video: of, at: parseTime(item.at ?? item.start) ?? 0, ...(parseTime(item.end) === undefined ? {} : { end: parseTime(item.end)! }), want,
      ...(typeof item.side === 'number' && item.side > 0 && item.side < 1e6 ? { side: item.side, unit: typeof item.unit === 'string' ? item.unit.trim().slice(0, 12) : 'cm' } : {}),
      ...(Array.isArray(item.measure) ? { measure: (item.measure as unknown[]).filter((line): line is [number, number, number, number] => Array.isArray(line) && line.length === 4 && line.every(part => typeof part === 'number' && part >= 0 && part <= 1)).slice(0, 30) } : {}) } : undefined;
  }
  if (item.tool === 'compare') {
    const side = (raw: unknown) => {
      const part = (raw ?? {}) as Record<string, unknown>, id = videoId(part.video), at = parseTime(part.at);
      return id && at !== undefined ? { video: id, at } : undefined;
    };
    const a = side(item.a), b = side(item.b);
    return a && b ? { tool: 'compare', a, b } : undefined;
  }
  if (!video) return;
  if (item.tool === 'info') return { tool: 'info', video };
  if (item.tool === 'frames') {
    const at = (Array.isArray(item.at) ? item.at : [item.at]).map(parseTime).filter((time): time is number => time !== undefined);
    return at.length ? { tool: 'frames', video, at: at.slice(0, videoLimits.framesPerRequest) } : undefined;
  }
  if (item.tool === 'window') {
    const start = parseTime(item.start), end = parseTime(item.end);
    if (start === undefined || end === undefined || end <= start) return;
    const fps = typeof item.fps === 'number' && item.fps > 0 ? Math.min(item.fps, videoLimits.windowFps) : undefined;
    const area = region(item.region);
    return { tool: 'window', video, start, end: Math.min(end, start + videoLimits.windowSeconds), ...(fps ? { fps } : {}), ...(area ? { region: area } : {}) };
  }
  if (item.tool === 'zoom') {
    const at = parseTime(item.at), area = region(item.region);
    return at !== undefined && area ? { tool: 'zoom', video, at, region: area } : undefined;
  }
  if (item.tool === 'watch') {
    const start = parseTime(item.start), end = parseTime(item.end), places = readPlaces(item, region);
    if (typeof places === 'string' || (start !== undefined && end !== undefined && end <= start)) return;
    return { tool: 'watch', video, ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }), ...places };
  }
  if (item.tool === 'transcript') {
    const query = typeof item.query === 'string' ? item.query.slice(0, 200).trim() : '';
    return { tool: 'transcript', video, ...(query ? { query } : {}), ...(item.lines === true ? { lines: true } : {}), ...(item.speakers === true ? { speakers: true } : {}) };
  }
}

/** The block as data. A stray invisible character or a comma too many does not cost the person their film. */
function blockData(body: string): unknown {
  const clean = body.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
  try { return JSON.parse(clean); } catch { return JSON.parse(clean.replace(/,(\s*[\]}])/g, '$1')); }
}

/** The valid requests in an answer, the files it wants made, why any of those cannot be read, and the answer without its request blocks. */
export function readVideoRequests(answer: string): { requests: VideoRequest[]; edits: MakeRequest[]; refused: string[]; text: string } {
  const requests: VideoRequest[] = [], edits: MakeRequest[] = [], refused: string[] = [];
  const text = answer.replace(BLOCK, (_whole, _fence: string, body: string) => {
    try {
      const parsed = blockData(body) as { requests?: unknown };
      const list = Array.isArray(parsed) ? parsed : parsed.requests;
      if (Array.isArray(list)) for (const item of list) {
        const tool = item && typeof item === 'object' ? (item as { tool?: unknown }).tool : undefined, asked = item as Record<string, unknown>;
        if (tool === 'edit' || tool === 'design' || tool === 'picture' || tool === 'code' || tool === 'speak' || tool === 'split' || tool === 'camera') {
          const edit = tool === 'edit' ? readEdit(asked, { region, video: value => idOf(value, /^[VP]\d{1,3}$/i) ?? (typeof value === 'string' ? madeName(value) : undefined) }) : tool === 'camera' ? readCamera(asked) : tool === 'speak' || tool === 'split' ? readSound(asked) : readDesignRequest(asked);
          if (typeof edit === 'string') refused.push(edit);
          else if (edits.length < videoLimits.editsPerAnswer) edits.push(edit);
          else refused.push(`only ${videoLimits.editsPerAnswer} files are made at a time`);
          continue;
        }
        const request = one(item);
        if (request && requests.length < videoLimits.requestsPerRound) requests.push(request);
      }
    } catch (error) {
      // Said, so it can be written again: a block that was dropped in silence left an answer that announced a file nobody made.
      refused.push(`the block was not readable as JSON (${error instanceof Error ? error.message.slice(0, 160) : 'broken'}); write the whole block again`);
    }
    return '';
  });
  return { requests, edits, refused, text: text.replace(/\n{3,}/g, '\n\n').trim() };
}
