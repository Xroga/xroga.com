/**
 * What an answer may ask to have made from the attached videos and recordings, read strictly, and the exact timeline
 * it works out to. Pure functions: nothing is decoded or written here. An edit that cannot be read or does not fit its
 * source is refused with the reason, so the answer never claims a file that was not made.
 */
import { parseTime } from './analysis';
import type { Cue, Placed } from './cues';
import type { Region } from './requests';

export type MadeFormat = 'mp4' | 'gif' | 'm4a' | 'wav' | 'srt' | 'vtt' | 'jpg' | 'png' | 'webp';
export const isStill = (format: MadeFormat) => format === 'jpg' || format === 'png' || format === 'webp';
/** A picture has no length of its own; a part of it lasts as long as it is shown. */
export const isPicture = (id: string) => id.startsWith('P');
export interface EditPart { video: string; start?: number; end?: number; speed: number; region?: Region }
export interface EditText { text: string; start?: number; end?: number; place: 'top' | 'middle' | 'bottom' }
export interface EditHide { video: string; at: number; region: Region; start?: number; end?: number; follow: boolean; style: 'blur' | 'box' }
export interface EditFocus { video: string; at: number; region: Region }
export interface EditOverlay { picture: string; region: Region; opacity: number; start?: number; end?: number }
export interface EditRequest {
  tool: 'edit'; name: string; format: MadeFormat; parts: EditPart[];
  /** Width to height, or exact pixels. */
  shape?: number; size?: [number, number]; fit: 'crop' | 'pad';
  mute: boolean; fade: number; tighten: boolean;
  captions: boolean; lines?: Cue[];
  texts: EditText[]; hide: EditHide[];
  music?: { video: string; volume: number };
  /** The crop follows this subject. */
  focus: EditFocus[];
  overlays: EditOverlay[];
  /** Half tones up or down, without changing the pace. */
  pitch: number;
  /** Quiet speech is brought to a normal loudness. */
  level: boolean;
  /** Everything but the subject is taken away; what shows instead is a colour, a picture or nothing. */
  cutout?: { region?: Region }; background?: string;
  outline: boolean;
}

const FORMATS: readonly MadeFormat[] = ['mp4', 'gif', 'm4a', 'wav', 'srt', 'vtt', 'jpg', 'png', 'webp'];
const number = (value: unknown, low: number, high: number) => typeof value === 'number' && value >= low && value <= high ? value : undefined;
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter(item => item && typeof item === 'object') as Record<string, unknown>[];

export interface Reading { region(value: unknown): Region | undefined; video(value: unknown): string | undefined }

/** The edit, or the reason it cannot be read. */
export function readEdit(item: Record<string, unknown>, read: Reading): EditRequest | string {
  const parts: EditPart[] = [];
  const raw = item.parts === undefined && item.video !== undefined ? [item] : list(item.parts);
  for (const part of raw) {
    const video = read.video(part.video);
    if (!video) return 'every part needs the id of an attached video, such as V1, or picture, such as P1';
    const start = part.start === undefined ? undefined : parseTime(part.start), lasts = isPicture(video) ? parseTime(part.seconds) ?? 3 : undefined;
    const end = lasts !== undefined ? Math.max(0.1, Math.min(600, lasts)) : part.end === undefined ? undefined : parseTime(part.end);
    if ((part.start !== undefined && start === undefined) || (part.end !== undefined && end === undefined)) return `the times of a part of ${video} could not be read; use seconds or m:ss`;
    if (end !== undefined && end <= (start ?? 0)) return `a part of ${video} ends before it starts`;
    const speed = part.speed === undefined ? 1 : number(part.speed, 0.25, 8);
    if (!speed) return 'speed must be between 0.25 and 8';
    const region = part.region === undefined ? undefined : read.region(part.region);
    if (part.region !== undefined && !region) return 'region must be [x, y, width, height] as fractions of the frame';
    parts.push({ video, speed, ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }), ...(region ? { region } : {}) });
  }
  if (!parts.length) return 'it names no part of a video or picture';
  const asked = typeof item.format === 'string' ? item.format.toLowerCase().replace(/^\./, '') : raw.length === 1 && isPicture(parts[0]!.video) ? 'png' : 'mp4';
  const format = FORMATS.find(one => one === (asked === 'jpeg' ? 'jpg' : asked));
  if (!format) return `${asked} files cannot be made here; mp4, gif, m4a, wav, srt, vtt, jpg, png and webp can`;
  let shape: number | undefined, size: [number, number] | undefined;
  if (item.shape !== undefined) {
    const match = /^(\d{1,2}(?:\.\d+)?)\s*[:x/]\s*(\d{1,2}(?:\.\d+)?)$/.exec(String(item.shape));
    shape = match ? Number(match[1]) / Number(match[2]) : undefined;
    if (!shape || shape < 0.2 || shape > 5) return 'shape must be a ratio such as 9:16';
  }
  if (item.size !== undefined) {
    const both = Array.isArray(item.size) ? item.size.map(value => number(value, 16, 3840)) : [];
    if (both.length !== 2 || !both[0] || !both[1]) return 'size must be [width, height] in pixels, up to 3840';
    size = [both[0], both[1]];
  }
  const range = (one: Record<string, unknown>) => {
    const start = one.start === undefined ? undefined : parseTime(one.start), end = one.end === undefined ? undefined : parseTime(one.end);
    return { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
  };
  const texts: EditText[] = [];
  for (const one of list(item.text ?? item.texts)) {
    if (typeof one.text !== 'string' || !one.text.trim()) return 'a text on the picture is empty';
    texts.push({ text: one.text.trim().slice(0, 400), place: one.place === 'top' || one.place === 'middle' ? one.place : 'bottom', ...range(one) });
  }
  const hide: EditHide[] = [];
  for (const one of list(item.hide)) {
    const region = read.region(one.region), at = parseTime(one.at ?? one.start ?? 0), video = read.video(one.video) ?? (parts.length === 1 ? parts[0]!.video : undefined);
    if (!region || at === undefined || !video) return 'something to hide needs video, at and region';
    hide.push({ video, at, region, follow: one.follow !== false, style: one.style === 'box' ? 'box' : 'blur', ...range(one) });
  }
  const focus: EditFocus[] = [];
  for (const one of list(item.focus)) {
    const area = read.region(one.region), at = parseTime(one.at ?? 0), video = read.video(one.video) ?? (parts.length === 1 ? parts[0]!.video : undefined);
    if (!area || at === undefined || !video) return 'focus needs video, at and the region of the subject';
    focus.push({ video, at, region: area });
  }
  const overlays: EditOverlay[] = [];
  for (const one of list(item.overlay ?? item.overlays)) {
    const picture = read.video(one.picture), area = read.region(one.region ?? [0.8, 0.04, 0.16, 0.16]);
    if (!picture || !isPicture(picture) || !area) return 'an overlay needs the id of an attached picture, such as P1, and region';
    overlays.push({ picture, region: area, opacity: number(one.opacity, 0.05, 1) ?? 1, ...range(one) });
  }
  const cut = item.cutout === true ? {} : item.cutout && typeof item.cutout === 'object' ? { ...(read.region((item.cutout as Record<string, unknown>).region) ? { region: read.region((item.cutout as Record<string, unknown>).region)! } : {}) } : undefined;
  if (cut && !isStill(format)) return 'a background is taken away from pictures only, not from moving video';
  if (cut && !isPicture(parts[0]!.video) && parts[0]!.start === undefined) return 'to cut a subject out of a video, give the moment as start';
  const behind = typeof item.background === 'string' ? item.background.trim() : undefined;
  if (behind && behind !== 'transparent' && !/^#[0-9a-f]{6}$/i.test(behind) && !(read.video(behind) && isPicture(read.video(behind)!))) return 'background must be transparent, a colour such as #ffffff, or a picture such as P2';
  let lines: Cue[] | undefined;
  if (item.lines !== undefined) {
    lines = [];
    for (const one of list(item.lines)) {
      const start = parseTime(one.start), end = parseTime(one.end);
      if (start === undefined || end === undefined || end <= start || typeof one.text !== 'string') return 'every caption line needs start, end and text';
      lines.push({ start, end, text: one.text.trim().slice(0, 400) });
    }
    if (!lines.length) return 'the caption lines are empty';
    if (new Set(parts.map(part => part.video)).size > 1) return 'your own caption lines need parts of a single video';
  }
  const track = item.music && typeof item.music === 'object' ? item.music as Record<string, unknown> : undefined, song = track && read.video(track.video);
  if (item.music !== undefined && !song) return 'music needs the id of an attached recording';
  const name = typeof item.name === 'string' ? item.name.normalize('NFKC').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\p{L}\p{M}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return {
    tool: 'edit', name: `${name || (isStill(format) ? 'picture' : 'video')}.${format}`, format, parts, fit: item.fit === 'pad' ? 'pad' : 'crop',
    ...(shape ? { shape } : {}), ...(size ? { size } : {}), mute: item.mute === true, fade: number(item.fade, 0, 5) ?? 0,
    tighten: item.tighten === true, captions: item.captions === true || Boolean(lines) || format === 'srt' || format === 'vtt', ...(lines ? { lines } : {}),
    texts, hide, ...(song ? { music: { video: song, volume: number(track!.volume, 0, 2) ?? 0.2 } } : {}),
    focus, overlays, pitch: number(item.pitch, -12, 12) ?? 0, level: item.level === true, outline: item.outline === true,
    ...(cut ? { cutout: cut } : {}), ...(behind ? { background: behind.startsWith('#') ? behind.toLowerCase() : behind === 'transparent' ? behind : read.video(behind)! } : {}),
  };
}

export interface SourceFacts { duration: number; width: number; height: number; fps: number; hasSound: boolean }
/** Stretches of a recording with nothing to hear. */
export interface Span { start: number; end: number }
export interface PlannedPart extends Placed { region: Region; frames: number }
export interface EditPlan { parts: PlannedPart[]; width: number; height: number; fps: number; frames: number; duration: number; removed: number }

/** The parts of a range that remain once its quiet stretches are taken out. */
function without(start: number, end: number, quiet: readonly Span[]): Span[] {
  const kept: Span[] = [];
  let from = start;
  for (const span of quiet) {
    if (span.end <= from || span.start >= end) continue;
    if (span.start - from > 0.05) kept.push({ start: from, end: span.start });
    from = Math.max(from, span.end);
  }
  if (end - from > 0.05) kept.push({ start: from, end });
  return kept;
}

const COMMON_RATES = [24, 25, 30, 50, 60];
function rateOf(sources: readonly SourceFacts[]): number {
  const fastest = Math.max(0, ...sources.map(source => source.fps));
  // Screen recordings write a picture only when something moves, so their average says little.
  if (!Number.isFinite(fastest) || fastest < 20) return 30;
  return COMMON_RATES.find(rate => Math.abs(rate - fastest) / rate < 0.03) ?? Math.min(60, Math.round(fastest));
}
const even = (value: number) => Math.max(2, 2 * Math.round(value / 2));

/**
 * Exact timeline of an edit. Each boundary is rounded once, from the running total, to a whole picture, so many short
 * parts add up to the right length and sound and picture stay together.
 */
export function planEdit(edit: EditRequest, factsOf: (video: string) => SourceFacts | undefined, quietOf: (video: string) => readonly Span[] = () => []): EditPlan {
  const sources: SourceFacts[] = [], cut: Array<Span & { video: string; speed: number; region: Region }> = [];
  let removed = 0;
  for (const part of edit.parts) {
    const facts = factsOf(part.video);
    if (!facts) throw new Error(`${part.video} is not available in this conversation.`);
    const start = part.start ?? 0, end = Math.min(part.end ?? facts.duration, facts.duration);
    if (start >= facts.duration - 0.02) throw new Error(`${part.video} is only ${facts.duration.toFixed(1)} seconds long, so nothing starts at ${start.toFixed(1)} seconds.`);
    const kept = edit.tighten ? without(start, end, quietOf(part.video)) : [{ start, end }];
    removed += end - start - kept.reduce((sum, span) => sum + span.end - span.start, 0);
    sources.push(facts);
    for (const span of kept) cut.push({ ...span, video: part.video, speed: part.speed, region: part.region ?? [0, 0, 1, 1] });
  }
  if (!cut.length) throw new Error('Nothing is left after the quiet parts are taken out.');
  const fps = edit.format === 'gif' ? 12 : rateOf(sources), parts: PlannedPart[] = [];
  let exact = 0, frame = 0;
  for (const span of cut) {
    exact += (span.end - span.start) / span.speed;
    const next = Math.max(frame + 1, Math.round(exact * fps));
    parts.push({ ...span, at: frame / fps, frames: next - frame });
    frame = next;
  }
  // The first part that has a picture decides the size; sound recordings have none.
  const seen = edit.parts.map(part => ({ part, facts: factsOf(part.video)! })).find(item => item.facts.width > 0);
  let width = 0, height = 0;
  if (seen) {
    const [, , w, h] = seen.part.region ?? [0, 0, 1, 1];
    width = seen.facts.width * w; height = seen.facts.height * h;
    if (edit.size) [width, height] = edit.size;
    else if (edit.shape) {
      // Cropping keeps the largest area of the shape; padding keeps the whole picture. Neither invents pixels.
      const wider = width / height > edit.shape;
      if (wider === (edit.fit === 'crop')) width = height * edit.shape; else height = width / edit.shape;
    }
    const longest = edit.format === 'gif' ? 480 : 3840, scale = Math.min(1, longest / Math.max(width, height));
    width = even(width * scale); height = even(height * scale);
  }
  return { parts, width, height, fps, frames: frame, duration: frame / fps, removed };
}

/** Where a region of the source lands in the finished picture, in pixels. */
export function landed(region: Region, part: Region, source: { width: number; height: number }, plan: { width: number; height: number }, fit: 'crop' | 'pad'): { x: number; y: number; width: number; height: number } {
  const w = part[2] * source.width, h = part[3] * source.height;
  const scale = fit === 'crop' ? Math.max(plan.width / w, plan.height / h) : Math.min(plan.width / w, plan.height / h);
  return {
    x: (region[0] - part[0]) * source.width * scale + (plan.width - w * scale) / 2, y: (region[1] - part[1]) * source.height * scale + (plan.height - h * scale) / 2,
    width: region[2] * source.width * scale, height: region[3] * source.height * scale,
  };
}
