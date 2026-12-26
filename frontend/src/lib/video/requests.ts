/**
 * The inspection requests an answer may make, read strictly. The text comes from a model that has
 * just looked at untrusted video, so every value is checked and bounded here; a request can only
 * ever read frames or speech of a video the user attached in this conversation.
 */
import { parseTime } from './analysis';
import { readEdit, type EditRequest } from './edits';
import { videoLimits } from './limits';

export type Region = [x: number, y: number, width: number, height: number];
export type VideoRequest =
  | { tool: 'frames'; video: string; at: number[] }
  | { tool: 'window'; video: string; start: number; end: number; fps?: number; region?: Region }
  | { tool: 'zoom'; video: string; at: number; region: Region }
  | { tool: 'compare'; a: { video: string; at: number }; b: { video: string; at: number } }
  | { tool: 'transcript'; video: string; query?: string; lines?: boolean }
  /** Real filmed clips from an open library, one for each search. */
  | { tool: 'footage'; find: string[]; tall?: true }
  /** Counts and follows what moves in front of a camera that stands still. */
  | { tool: 'watch'; video: string; start?: number; end?: number; line?: [number, number, number, number]; region?: Region };

const BLOCK = /(?:^|\n)[ \t]*(`{3,}|~{3,})[ \t]*xroga-video[^\n]*\n([\s\S]*?)(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/g;
const idOf = (value: unknown, kind: RegExp) => typeof value === 'string' && kind.test(value.trim()) ? value.trim().toUpperCase() : undefined;
const videoId = (value: unknown) => idOf(value, /^V\d{1,3}$/i);

function region(value: unknown): Region | undefined {
  if (!Array.isArray(value) || value.length !== 4 || value.some(part => typeof part !== 'number' || !Number.isFinite(part))) return;
  const [x, y, width, height] = value as Region;
  if (x < 0 || y < 0 || x >= 1 || y >= 1 || width <= 0 || height <= 0) return;
  return [x, y, Math.max(0.02, Math.min(width, 1 - x)), Math.max(0.02, Math.min(height, 1 - y))];
}

function one(value: unknown): VideoRequest | undefined {
  if (!value || typeof value !== 'object') return;
  const item = value as Record<string, unknown>, video = videoId(item.video);
  if (item.tool === 'footage') {
    const find = (Array.isArray(item.find) ? item.find : [item.find]).flatMap(words => typeof words === 'string' && words.trim() ? [words.trim().slice(0, 120)] : []);
    return find.length ? { tool: 'footage', find: [...new Set(find)].slice(0, videoLimits.clipsPerRequest), ...(item.tall === true ? { tall: true as const } : {}) } : undefined;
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
    const start = parseTime(item.start), end = parseTime(item.end), area = region(item.region), line = Array.isArray(item.line) && item.line.length === 4 && item.line.every(value => typeof value === 'number' && value >= 0 && value <= 1) ? item.line as [number, number, number, number] : undefined;
    if (start !== undefined && end !== undefined && end <= start) return;
    return { tool: 'watch', video, ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }), ...(line ? { line } : {}), ...(area ? { region: area } : {}) };
  }
  if (item.tool === 'transcript') {
    const query = typeof item.query === 'string' ? item.query.slice(0, 200).trim() : '';
    return { tool: 'transcript', video, ...(query ? { query } : {}), ...(item.lines === true ? { lines: true } : {}) };
  }
}

/** The block as data. A stray invisible character or a comma too many does not cost the person their film. */
function blockData(body: string): unknown {
  const clean = body.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
  try { return JSON.parse(clean); } catch { return JSON.parse(clean.replace(/,(\s*[\]}])/g, '$1')); }
}

/** The valid requests in an answer, the files it wants made, why any of those cannot be read, and the answer without its request blocks. */
export function readVideoRequests(answer: string): { requests: VideoRequest[]; edits: EditRequest[]; refused: string[]; text: string } {
  const requests: VideoRequest[] = [], edits: EditRequest[] = [], refused: string[] = [];
  const text = answer.replace(BLOCK, (_whole, _fence: string, body: string) => {
    try {
      const parsed = blockData(body) as { requests?: unknown };
      const list = Array.isArray(parsed) ? parsed : parsed.requests;
      if (Array.isArray(list)) for (const item of list) {
        if (item && typeof item === 'object' && (item as { tool?: unknown }).tool === 'edit') {
          const edit = readEdit(item as Record<string, unknown>, { region, video: value => idOf(value, /^[VP]\d{1,3}$/i) });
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
