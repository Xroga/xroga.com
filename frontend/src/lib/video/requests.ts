/**
 * The inspection requests an answer may make, read strictly. The text comes from a model that has
 * just looked at untrusted video, so every value is checked and bounded here; a request can only
 * ever read frames or speech of a video the user attached in this conversation.
 */
import { parseTime } from './analysis';
import { videoLimits } from './limits';

export type Region = [x: number, y: number, width: number, height: number];
export type VideoRequest =
  | { tool: 'frames'; video: string; at: number[] }
  | { tool: 'window'; video: string; start: number; end: number; fps?: number; region?: Region }
  | { tool: 'zoom'; video: string; at: number; region: Region }
  | { tool: 'compare'; a: { video: string; at: number }; b: { video: string; at: number } }
  | { tool: 'transcript'; video: string; query?: string };

const BLOCK = /(?:^|\n)[ \t]*(`{3,}|~{3,})[ \t]*xroga-video[^\n]*\n([\s\S]*?)(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/g;
const videoId = (value: unknown) => typeof value === 'string' && /^V\d{1,3}$/i.test(value.trim()) ? value.trim().toUpperCase() : undefined;

function region(value: unknown): Region | undefined {
  if (!Array.isArray(value) || value.length !== 4 || value.some(part => typeof part !== 'number' || !Number.isFinite(part))) return;
  const [x, y, width, height] = value as Region;
  if (x < 0 || y < 0 || x >= 1 || y >= 1 || width <= 0 || height <= 0) return;
  return [x, y, Math.max(0.02, Math.min(width, 1 - x)), Math.max(0.02, Math.min(height, 1 - y))];
}

function one(value: unknown): VideoRequest | undefined {
  if (!value || typeof value !== 'object') return;
  const item = value as Record<string, unknown>, video = videoId(item.video);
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
  if (item.tool === 'transcript') {
    const query = typeof item.query === 'string' ? item.query.slice(0, 200).trim() : '';
    return { tool: 'transcript', video, ...(query ? { query } : {}) };
  }
}

/** The valid requests in an answer, and the answer with every request block removed. */
export function readVideoRequests(answer: string): { requests: VideoRequest[]; text: string } {
  const requests: VideoRequest[] = [];
  const text = answer.replace(BLOCK, (_whole, _fence: string, body: string) => {
    try {
      const parsed = JSON.parse(body) as { requests?: unknown };
      const list = Array.isArray(parsed) ? parsed : parsed.requests;
      if (Array.isArray(list)) for (const item of list) {
        const request = one(item);
        if (request && requests.length < videoLimits.requestsPerRound) requests.push(request);
      }
    } catch { /* An unfinished or malformed block is removed and asks for nothing. */ }
    return '';
  });
  return { requests, text: text.replace(/\n{3,}/g, '\n\n').trim() };
}
