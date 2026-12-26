/**
 * What an answer may ask to have made from the attached videos and recordings, read strictly, and the exact timeline
 * it works out to. Pure functions: nothing is decoded or written here. An edit that cannot be read or does not fit its
 * source is refused with the reason, so the answer never claims a file that was not made.
 */
import { readGrade } from './grade';
import { ramped, readZooms, type ZoomKey } from './keys';
import { onBeats } from './beats';
import { readLens, type Lens } from './lens';
import { isAss, keptText, parseCube, parseCues } from './texts';
import { readPlaces, type WatchAsk } from './watch';
import { STACKS, type Stack } from './stack';
import { parseTime } from './analysis';
import type { Cue, Placed } from './cues';
import type { MusicStyle } from './effects';
import type { Corners, Style } from './pixels';
import type { Extras, View } from './extras';
import type { Region } from './requests';
import { ONCE, readScore, ROOMS, SOUNDS, type Score, type SoundKind, type SoundLook } from './sounds';

export type MadeFormat = 'mp4' | 'webm' | 'mov' | 'gif' | 'apng' | 'awebp' | 'm4a' | 'mp3' | 'wav' | 'flac' | 'ogg' | 'srt' | 'vtt' | 'txt' | 'csv' | 'jpg' | 'png' | 'webp';
export const isFilm = (format: MadeFormat) => format === 'mp4' || format === 'webm' || format === 'mov';
export const isWords = (format: MadeFormat) => format === 'srt' || format === 'vtt' || format === 'txt' || format === 'csv';
/** Pictures that move, written picture by picture. */
export const isLoop = (format: MadeFormat) => format === 'gif' || format === 'apng' || format === 'awebp';
/** Moving files whose pictures can let the page behind show. */
export const isClear = (format: MadeFormat) => format === 'webm' || format === 'apng' || format === 'awebp';
export const isStill = (format: MadeFormat) => format === 'jpg' || format === 'png' || format === 'webp';
/** A picture has no length of its own; a part of it lasts as long as it is shown. */
export const isPicture = (id: string) => id.startsWith('P');
/** Stands for a part that is only words on a colour. */
export const CARD = 'CARD';
/** A sound worked out here, not recorded: S1, S2 and so on. */
export type MadeSound = { sound: SoundKind; seconds: number } | { tune: Score; seconds: number };
export const isMade = (id: string) => /^S\d+$/.test(id);
export interface Card { text: string; sub?: string; background: string; color: string }
export type Move = 'in' | 'out' | 'left' | 'right' | 'up' | 'down' | 'orbit';
export interface EditPart { video: string; start?: number; end?: number; speed: number; /** The speed slides to this one by the end of the part. */ speedTo?: number; region?: Region; card?: Card; reverse?: boolean; hold?: number; move?: Move; /** A picture with real distance: near things move more than far ones. */ deep?: boolean; /** The moment that makes the best still is looked for. */ best?: boolean; /** Words that stand over this part for as long as it is seen. */ say?: EditText }
export type Place = 'top' | 'middle' | 'bottom';
export interface EditText { text: string; start?: number; end?: number; place: Place; color?: string; box?: string; size: number }
export interface EditHide { video: string; at: number; region: Region; start?: number; end?: number; follow: boolean; style: 'blur' | 'box'; /** Found by a model on the device all through the video, instead of pointed at. */ what?: string }
export interface EditFocus { video: string; at: number; region: Region }
/** Colours and sharpness. 1 leaves brightness, contrast and saturation as they are, 0 the others. */
export interface Look { brightness: number; contrast: number; saturation: number; warmth: number; sharpen: number; calm: number; blur: number; vignette: number; filter?: 'grey' | 'sepia' | 'negative' | 'faded'; auto: boolean }
/** Another video or picture shown at the same time, in a place of the finished picture. */
export interface EditWith { video: string; place: Region; start: number; behind: boolean; volume: number; fit: 'crop' | 'pad'; /** 0 square corners to 1 a circle. */ round: number }
/** A sound laid over the finished file at a moment. */
export interface EditSound { video: string; at: number; from: number; seconds?: number; volume: number }
export interface EditBleep { video: string; start: number; end: number; beep: boolean }
export interface EditOverlay { picture: string; region: Region; opacity: number; start?: number; end?: number }
export const TRANSITIONS = ['fade', 'black', 'white', 'slide', 'up', 'down', 'push', 'wipe', 'zoom', 'circle', 'clock', 'doors', 'blinds', 'blur', 'squares', 'dissolve', 'spin'] as const;
export type Transition = typeof TRANSITIONS[number];
export const WAVES = ['bars', 'line', 'circle', 'spectrum'] as const;
export interface EditRequest {
  tool: 'edit'; name: string; format: MadeFormat; parts: EditPart[];
  /** Width to height, or exact pixels. */
  shape?: number; size?: [number, number]; fit: 'crop' | 'pad';
  mute: boolean; fade: number; tighten: boolean;
  captions: boolean; lines?: Cue[]; /** An attached ASS file drawn with its own look. */ styled?: { name: string; print: string };
  texts: EditText[]; hide: EditHide[];
  music?: { video?: string; style?: MusicStyle; volume: number; duck: boolean };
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
  /** A quarter, half or three-quarter turn, and mirroring. */
  turn: 0 | 90 | 180 | 270; flip?: 'horizontal' | 'vertical';
  look?: Look;
  /** Moments at which the picture is drawn closer. */ zooms?: ZoomKey[];
  /** Sharp at one distance, soft before and behind it, as a wide lens does. */ portrait?: Lens;
  /** Shots are shortened so each starts on a beat of the music; `beats` are found from it before planning. */ onBeat?: boolean; beats?: number[];
  /** A colour of the picture that becomes see-through. */
  key?: { colour: [number, number, number]; width: number };
  transition?: { style: Transition; seconds: number };
  steady: boolean; /** Old television pictures, whose lines hold two moments. */ deinterlace: boolean;
  withs: EditWith[]; place?: Region;
  /** The word being said is coloured. */
  words: boolean; captionPlace: Place;
  /** Moving bars for a sound recording shown as a video. */
  wave: false | typeof WAVES[number];
  /** Moving things are boxed, numbered and counted on the picture. */
  mark?: Omit<WatchAsk, 'least'>;
  /** Pictures only. */
  flatten?: 'colour' | 'ink' | 'only'; corners?: Corners; erase: Array<{ video: string; region: Region }>; panorama: boolean; /** Several photos of one scene as one better one. */ stack?: Stack; mask: boolean;
  style?: Style;
  /** One file from each part instead of one from all. */
  each: boolean;
  clean: boolean; keep?: 'voice' | 'music'; effect?: 'robot' | 'echo' | 'phone'; bass: number; treble: number;
  bleeps: EditBleep[];
  made: Record<string, MadeSound>; sounds: EditSound[]; voice: SoundLook;
  more: Extras; /** Degrees. */ straighten: number; lens: number; view?: View; borders: boolean;
  /** Movement leaves a trail, 0 to 1; or pictures are mixed so that slowed movement flows. */ trail: number; smooth: boolean;
  /** Flashing and flicker are eased. */ calmFlashes?: boolean;
  /** A line that grows with time, and a running time, on the picture. */ progress?: string; counter?: { way: 'up' | 'down'; place: Place };
  fps?: number; /** The longest side wanted. */ longest?: number; /** Most bytes of the file. */ under?: number;
  /** One file for every so many seconds; a still every so many seconds; one picture showing many moments. */ split?: number; every?: number; sheet?: { count: number; columns: number };
  /** At most so many words of a caption at a time. */ captionWords?: number;
  tags?: { title?: string; artist?: string; album?: string; comment?: string; cover?: string };
  /** The pictures and sound are taken over as they are, without writing them anew. */ copy: boolean;
}

const FORMATS: readonly MadeFormat[] = ['mp4', 'webm', 'mov', 'gif', 'apng', 'awebp', 'm4a', 'mp3', 'wav', 'flac', 'ogg', 'srt', 'vtt', 'txt', 'csv', 'jpg', 'png', 'webp'];
const number = (value: unknown, low: number, high: number) => typeof value === 'number' && value >= low && value <= high ? value : undefined;
const oneOf = <T extends string>(value: unknown, all: readonly T[]): T | undefined => all.find(one => one === value);
const colourOf = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : undefined;
export const channels = (hex: string): [number, number, number] => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]).filter(item => item && typeof item === 'object') as Record<string, unknown>[];

export interface Reading { region(value: unknown): Region | undefined; video(value: unknown): string | undefined }

/** The edit, or the reason it cannot be read. */
/** Words over the picture, with how they look. */
const wordsOf = (one: Record<string, unknown>): EditText | undefined => (typeof one.text === 'string' && one.text.trim() ? { text: one.text.trim().slice(0, 400), place: one.place === 'top' || one.place === 'middle' ? one.place : 'bottom', size: number(one.size, 0.4, 4) ?? 1, ...(colourOf(one.color) ? { color: colourOf(one.color)! } : {}), ...(colourOf(one.box) ? { box: colourOf(one.box)! } : {}) } : undefined);

export function readEdit(item: Record<string, unknown>, read: Reading): EditRequest | string {
  const parts: EditPart[] = [], made: Record<string, MadeSound> = {};
  /** A sound of the list or a tune from notes gets an id of its own; anything else is no such sound. */
  const makes = (one: Record<string, unknown>): string | { why: string } | undefined => {
    if (one.sound === undefined && one.tune === undefined) return;
    const id = `S${Object.keys(made).length + 1}`, seconds = parseTime(one.seconds);
    if (one.tune !== undefined) { const tune = readScore(one.tune); if (typeof tune === 'string') return { why: tune }; made[id] = { tune, seconds: tune.seconds }; return id; }
    const sound = SOUNDS.find(kind => kind === one.sound);
    if (!sound) return { why: `sound must be one of ${SOUNDS.join(', ')}` };
    made[id] = { sound, seconds: ONCE[sound] ?? Math.max(0.3, Math.min(10_800, seconds ?? 30)) };
    return id;
  };
  const raw = item.parts === undefined && item.video !== undefined ? [item] : list(item.parts);
  for (const part of raw) {
    if (typeof part.card === 'string') {
      if (!part.card.trim()) { if (raw.length > 1) continue; return 'a card has no words'; }
      parts.push({ video: CARD, speed: 1, start: 0, end: Math.max(0.3, Math.min(600, parseTime(part.seconds) ?? 3)), card: { text: part.card.trim().slice(0, 300), background: colourOf(part.background) ?? '#101828', color: colourOf(part.color) ?? '#ffffff', ...(typeof part.sub === 'string' && part.sub.trim() ? { sub: part.sub.trim().slice(0, 300) } : {}) } });
      continue;
    }
    const own = makes(part);
    if (typeof own === 'object') return own.why;
    if (own) { parts.push({ video: own, speed: 1, start: 0, end: Math.min(parseTime(part.seconds) ?? Infinity, made[own]!.seconds) }); continue; }
    const video = read.video(part.video);
    if (!video) return 'every part needs the id of an attached video, such as V1, or picture, such as P1, a card with words, a sound or a tune';
    const hold = part.hold === undefined ? undefined : number(part.hold, 0.1, 60);
    if (part.hold !== undefined && (!hold || isPicture(video) || part.start === undefined)) return 'a held moment needs a video, start and hold in seconds up to 60';
    const best = part.start === 'best' && !isPicture(video), start = part.start === undefined || best ? undefined : parseTime(part.start), lasts = isPicture(video) ? parseTime(part.seconds) ?? 3 : undefined;
    const end = lasts !== undefined ? Math.max(0.1, Math.min(600, lasts)) : part.end === undefined ? undefined : parseTime(part.end);
    if ((part.start !== undefined && start === undefined && !best) || (part.end !== undefined && end === undefined)) return `the times of a part of ${video} could not be read; use seconds or m:ss`;
    if (end !== undefined && end <= (start ?? 0)) return `a part of ${video} ends before it starts`;
    const slide = Array.isArray(part.speed) && part.speed.length === 2 ? part.speed : undefined;
    const speed = part.speed === undefined ? 1 : number(slide ? slide[0] : part.speed, 0.1, 100), speedTo = slide ? number(slide[1], 0.1, 100) : undefined;
    if (!speed || (slide && !speedTo)) return 'speed must be between 0.1 and 100, or two such numbers, from and to';
    const region = part.region === undefined ? undefined : read.region(part.region);
    if (part.region !== undefined && !region) return 'region must be [x, y, width, height] as fractions of the frame';
    const say = part.text && typeof part.text === 'object' ? wordsOf(part.text as Record<string, unknown>) : wordsOf(part);
    const piece: EditPart = { video, speed, ...(speedTo && speedTo !== speed ? { speedTo } : {}), ...(best ? { best } : {}), ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }), ...(region ? { region } : {}), ...(part.reverse === true && !isPicture(video) ? { reverse: true } : {}), ...(hold ? { hold } : {}), ...(say ? { say } : {}),
      ...(oneOf(part.move, ['in', 'out', 'left', 'right', 'up', 'down', 'orbit'] as const) ? { move: part.move as Move } : part.move === 'zoom' ? { move: 'in' as const } : {}), ...(isPicture(video) && (part.deep === true || part.move === 'orbit') ? { deep: true } : {}) };
    if (part.deep === true && !isPicture(video)) return 'deep gives distance to a still picture; for a video, save the moment as a png first and use that';
    // Forwards and back again, and the whole as often as asked.
    const once = part.boomerang === true && !isPicture(video) && !hold ? [piece, { ...piece, reverse: true }] : [piece];
    for (let i = 0; i < Math.round(number(part.loop, 1, 100) ?? 1); i += 1) parts.push(...once.map(one => ({ ...one })));
  }
  // A subtitle file alone can be written in another format.
  const alone = !parts.length && typeof item.lines === 'string' ? keptText(item.lines) : undefined, last = alone && parseCues(alone.text).at(-1)?.end;
  if (last) parts.push({ video: CARD, speed: 1, start: 0, end: last, card: { text: '-', background: '#000000', color: '#ffffff' } });
  if (parts.length > 400) return 'an edit can have up to 400 parts';
  if (!parts.length) return 'it names no part of a video or picture';
  // The kind asked for, else the one the name ends in. One picture alone stays a picture, unless it is to last or to sound.
  const ending = typeof item.name === 'string' ? /\.(\w{3,4})$/.exec(item.name.trim())?.[1]?.toLowerCase() : undefined, moves = Boolean(item.music) || Number((raw[0] as { seconds?: unknown } | undefined)?.seconds) > 0, onlySound = parts.every(part => isMade(part.video)) && !item.wave;
  const asked = typeof item.format === 'string' ? item.format.toLowerCase().replace(/^\./, '') : ending && (ending === 'jpeg' || FORMATS.some(one => one === ending)) ? ending : onlySound ? 'm4a' : (raw.length === 1 && isPicture(parts[0]!.video) && !moves) ? 'png' : parts[0]!.best || item.sheet || item.every ? 'jpg' : 'mp4';
  const format = FORMATS.find(one => one === (asked === 'jpeg' ? 'jpg' : asked));
  if (!format) return `${asked} files cannot be made here; mp4, webm, mov, gif, apng, awebp, m4a, mp3, wav, flac, ogg, srt, vtt, txt, csv, jpg, png and webp can`;
  let shape: number | undefined, size: [number, number] | undefined;
  if (item.shape !== undefined) {
    const match = /^(\d{1,2}(?:\.\d+)?)\s*[:x/]\s*(\d{1,2}(?:\.\d+)?)$/.exec(String(item.shape));
    shape = match ? Number(match[1]) / Number(match[2]) : undefined;
    if (!shape || shape < 0.2 || shape > 5) return 'shape must be a ratio such as 9:16';
  }
  if (item.size !== undefined) {
    const both = Array.isArray(item.size) ? item.size.map(value => number(value, 16, 7680)) : [];
    if (both.length !== 2 || !both[0] || !both[1]) return 'size must be [width, height] in pixels, up to 7680';
    size = [both[0], both[1]];
  }
  const range = (one: Record<string, unknown>) => {
    const start = one.start === undefined ? undefined : parseTime(one.start), end = one.end === undefined ? undefined : parseTime(one.end);
    return { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
  };
  const texts: EditText[] = [];
  for (const one of list(item.text ?? item.texts)) {
    if (typeof one.text !== 'string' || !one.text.trim()) return 'a text on the picture is empty';
    texts.push({ ...wordsOf(one)!, ...range(one) });
  }
  const hide: EditHide[] = [];
  for (const one of list(item.hide)) {
    if (typeof one.what === 'string' && one.what.trim()) {
      const id = read.video(one.video) ?? parts.find(part => part.video !== CARD && !isMade(part.video))?.video;
      if (!id) return 'something to hide needs the id of its video or picture';
      hide.push({ video: id, at: 0, region: [0, 0, 1, 1], follow: true, style: one.style === 'box' ? 'box' : 'blur', what: one.what.trim().toLowerCase().slice(0, 40), ...range(one) });
      continue;
    }
    const region = read.region(one.region), at = parseTime(one.at ?? one.start ?? 0), video = read.video(one.video) ?? (parts.length === 1 ? parts[0]!.video : undefined);
    if (!region || at === undefined || !video) return 'something to hide needs video, at and region, or what, such as faces';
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
  const cut = item.cutout === true ? {} : item.cutout && typeof item.cutout === 'object' ? { ...(read.region((item.cutout as Record<string, unknown>).region) ? { region: read.region((item.cutout as Record<string, unknown>).region)! } : {}) } : undefined, moving = !isStill(format);
  if (cut && (isWords(format) || !(isFilm(format) || isLoop(format)) && moving)) return 'a background is taken away from pictures and videos, not from sound or words';
  if (cut?.region && moving) return 'in a moving video the subject is found by itself, in every picture; leave region out';
  if (cut && !moving && !isPicture(parts[0]!.video) && parts[0]!.start === undefined) return 'to cut a subject out of a video, give the moment as start';
  const behind = typeof item.background === 'string' ? item.background.trim() : undefined;
  if (behind && behind !== 'transparent' && behind !== 'blur' && !/^#[0-9a-f]{6}$/i.test(behind) && !(read.video(behind) && isPicture(read.video(behind)!))) return 'background must be transparent, blur, a colour such as #ffffff, or a picture such as P2';
  if (behind === 'transparent' && moving && !isClear(format)) return `${format} files cannot be see-through; webm, apng and awebp can, or give a background colour or picture`;
  let lines: Cue[] | undefined, styled: EditRequest['styled'];
  if (item.lines !== undefined) {
    lines = [];
    if (typeof item.lines === 'string') {
      const file = keptText(item.lines);
      if (!file || /\.cube$/i.test(item.lines)) return `the subtitle file ${item.lines.slice(0, 80)} is not attached in this conversation`;
      lines.push(...parseCues(file.text));
      if (isAss(file.text) && !isWords(format) && item.captions !== 'words' && item.captionPlace === undefined && item.captionWords === undefined) styled = { name: item.lines, print: file.print };
    } else for (const one of list(item.lines)) {
      const start = parseTime(one.start), end = parseTime(one.end);
      if (start === undefined || end === undefined || end <= start || typeof one.text !== 'string') return 'every caption line needs start, end and text';
      lines.push({ start, end, text: one.text.trim().slice(0, 400) });
    }
    if (!lines.length && !styled) return 'the caption lines are empty';
    if (new Set(parts.map(part => part.video)).size > 1) return 'your own caption lines need parts of a single video';
  }
  const track = item.music && typeof item.music === 'object' ? item.music as Record<string, unknown> : undefined, own = track && makes(track), song = track && (typeof own === 'string' ? own : read.video(track.video)), tune = track && oneOf(track.style, ['calm', 'bright', 'tense', 'beat'] as const);
  if (typeof own === 'object') return own.why;
  if (item.music !== undefined && !song && !tune) return 'music needs the id of an attached recording, a tune from notes, a sound, or style calm, bright, tense or beat';
  const sounds: EditSound[] = [];
  for (const one of list(item.sounds)) {
    const id = makes(one), video = typeof id === 'string' ? id : read.video(one.video);
    if (typeof id === 'object') return id.why;
    if (!video || isPicture(video)) return 'every one of sounds needs sound, tune or the id of a recording, and at';
    sounds.push({ video, at: parseTime(one.at) ?? 0, from: parseTime(one.from) ?? 0, volume: number(one.volume, 0, 4) ?? 1, ...(parseTime(one.seconds) ? { seconds: parseTime(one.seconds)! } : {}) });
  }
  if (sounds.length > 60) return 'up to 60 sounds are laid over one file';
  const looks = item.look && typeof item.look === 'object' ? item.look as Record<string, unknown> : undefined;
  const look: Look | undefined = looks && { brightness: number(looks.brightness, 0.2, 3) ?? 1, contrast: number(looks.contrast, 0.2, 3) ?? 1, saturation: number(looks.saturation, 0, 3) ?? 1, warmth: number(looks.warmth, -1, 1) ?? 0, sharpen: number(looks.sharpen, 0, 1) ?? 0, calm: number(looks.denoise ?? looks.calm, 0, 1) ?? 0, blur: number(looks.blur, 0, 1) ?? 0, vignette: number(looks.vignette, 0, 1) ?? 0, auto: looks.auto === true, ...(oneOf(looks.filter, ['grey', 'sepia', 'negative', 'faded'] as const) ? { filter: looks.filter as Look['filter'] } : {}) };
  const keyed = item.key && typeof item.key === 'object' ? item.key as Record<string, unknown> : undefined, keyColour = keyed && colourOf(keyed.color ?? keyed.colour);
  if (item.key !== undefined && !keyColour) return 'key needs the colour to take out, such as {"color":"#00b140"}';
  const changes = item.transition === undefined ? undefined : typeof item.transition === 'string' ? { style: item.transition } : item.transition as Record<string, unknown>, change = changes && oneOf(changes.style, TRANSITIONS);
  if (changes && !change) return `transition must be one of ${TRANSITIONS.join(', ')}`;
  const withs: EditWith[] = [];
  for (const one of list(item.with)) {
    const video = read.video(one.video), place = read.region(one.place);
    if (!video || !place) return 'with needs the id of a video or picture and its place [x, y, width, height] in the finished picture';
    withs.push({ video, place, start: parseTime(one.start) ?? 0, behind: one.behind === true, volume: number(one.volume, 0, 2) ?? 0, fit: one.fit === 'pad' ? 'pad' : 'crop', round: one.round === true || one.round === 'circle' ? 1 : number(one.round, 0, 1) ?? 0 });
  }
  if (withs.length > 8) return 'at most 8 other videos or pictures are shown at the same time';
  const place = item.place === undefined ? undefined : read.region(item.place);
  if (item.place !== undefined && !place) return 'place must be [x, y, width, height] as fractions of the finished picture';
  const turn = item.turn === undefined ? 0 : ([90, 180, 270] as const).find(one => one === (Number(item.turn) + 360) % 360);
  if (turn === undefined) return 'turn must be 90, 180 or 270 degrees clockwise';
  const four = Array.isArray(item.corners) && item.corners.length === 4 && item.corners.every(one => Array.isArray(one) && one.length === 2 && one.every(value => number(value, 0, 1) !== undefined)) ? item.corners as Corners : undefined;
  const flat = item.flatten === true ? 'colour' as const : oneOf(item.flatten, ['colour', 'ink', 'only'] as const), erase: EditRequest['erase'] = [];
  if ((item.corners !== undefined && !four) || (item.flatten && !flat)) return 'flatten must be true, "ink" or "only", with corners as four [x, y] points clockwise from the top left';
  for (const one of list(item.erase)) {
    const region = read.region(one.region), video = read.video(one.video ?? one.picture) ?? parts.find(part => part.video !== CARD)?.video;
    if (!region || !video) return 'something to take out needs its region';
    erase.push({ video, region });
  }
  const still = (id: string | undefined) => Boolean(id && isPicture(id));
  if ((flat || item.panorama === true || erase.length) && !isStill(format) && !(erase.length ? erase.map(one => one.video) : parts.map(part => part.video)).every(still)) return 'flattening, joining and taking things out are done on pictures; in a moving video, hide covers and follows instead';
  if (item.panorama === true && (parts.length < 2 || !parts.every(part => still(part.video)) || !isStill(format))) return 'a panorama needs two or more overlapping pictures, in order, as a jpg or png';
  if (item.stack !== undefined && !oneOf(item.stack, STACKS)) return `stack must be one of ${STACKS.join(', ')}`;
  if (item.stack !== undefined && (parts.length < (item.stack === 'empty' ? 3 : 2) || parts.length > 12 || !parts.every(part => still(part.video)) || !isStill(format))) return 'stacking needs 2 to 12 photos of the same scene (3 or more to leave out who walks by), as a jpg or png';
  const bleeps: EditBleep[] = [];
  for (const one of list(item.bleep)) {
    const start = parseTime(one.start), end = parseTime(one.end), video = read.video(one.video) ?? parts.find(part => part.video !== CARD)?.video;
    if (start === undefined || end === undefined || end <= start || !video) return 'a bleep needs start and end in source times';
    bleeps.push({ video, start, end, beep: one.style !== 'silent' });
  }
  const marked = item.mark && typeof item.mark === 'object' ? item.mark as Record<string, unknown> : item.mark === true ? {} : undefined;
  const places = marked && readPlaces(marked, read.region);
  if (typeof places === 'string') return places;
  let lut: Extras['lut'];
  if (looks?.lut !== undefined) {
    const table = keptText(String(looks.lut));
    if (!table || !/\.cube$/i.test(String(looks.lut))) return `the colour table ${String(looks.lut).slice(0, 80)} is not attached in this conversation; a .cube file is needed`;
    try { parseCube(table.text); } catch (error) { return `the colour table ${String(looks.lut).slice(0, 80)} cannot be used: ${error instanceof Error ? error.message : 'it could not be read'}`; }
    lut = { name: String(looks.lut), amount: number(looks.lutAmount, 0, 1) ?? 1, print: table.print };
  }
  const grade = readGrade(item.grade ?? looks?.grade, value => { const colour = colourOf(value); return colour ? channels(colour) : undefined; });
  if (typeof grade === 'string') return grade;
  const zooms = readZooms(item.zooms, parseTime);
  if (typeof zooms === 'string') return zooms;
  const portrait = readLens(item.portrait);
  if (typeof portrait === 'string') return portrait;
  if (portrait && !parts.every(part => part.video === CARD || isPicture(part.video))) return 'portrait works on pictures; for a moving video use cutout true with background "blur"';
  if (item.onBeat === true && item.music === undefined) return 'onBeat needs music';
  const all = { ...looks, ...item } as Record<string, unknown>, only = colourOf(looks?.only), like = read.video(looks?.like);
  if (looks?.like !== undefined && !(like && isPicture(like))) return 'like needs the id of the picture whose colours are wanted, such as P1';
  const more: Extras = { grain: number(all.grain, 0, 1) ?? 0, glitch: number(all.glitch, 0, 1) ?? 0, pixelate: number(all.pixelate, 0, 1) ?? 0, posterize: number(all.posterize, 0, 1) ?? 0, hue: number(all.hue, -360, 360) ?? 0, ...(grade ? { grade } : {}), ...(lut ? { lut } : {}), ...(only ? { only: channels(only) } : {}), ...(like ? { like } : {}), ...(all.miniature === true ? { tilt: 0.55 } : number(all.miniature, 0, 1) === undefined ? {} : { tilt: number(all.miniature, 0, 1)! }) };
  const heard = item.sound && typeof item.sound === 'object' ? item.sound as Record<string, unknown> : {}, yes = (key: string) => heard[key] === true;
  const voice: SoundLook = { compress: yes('compress'), gate: yes('gate'), ess: yes('ess'), clicks: yes('clicks'), mono: yes('mono'), around: yes('around'), chorus: yes('chorus'), flanger: yes('flanger'), tremolo: yes('tremolo'), vibrato: yes('vibrato'), pan: number(heard.pan, -1, 1) ?? 0, wide: number(heard.wide, 0, 1) ?? 0,
    ...(oneOf(heard.room, ROOMS) ? { room: heard.room as typeof ROOMS[number] } : {}), ...(oneOf(heard.side, ['left', 'right'] as const) ? { side: heard.side as 'left' } : {}), ...(number(heard.loudness, -40, -5) ? { loudness: heard.loudness as number } : {}), ...(number(heard.lowest, 10, 12_000) ? { lowest: heard.lowest as number } : {}), ...(number(heard.highest, 100, 20_000) ? { highest: heard.highest as number } : {}) };
  const view = item.view && typeof item.view === 'object' ? item.view as Record<string, unknown> : undefined, sheet = item.sheet === true ? {} : item.sheet && typeof item.sheet === 'object' ? item.sheet as Record<string, unknown> : undefined;
  const sharpness = { '720p': 1280, '1080p': 1920, '1440p': 2560, '2k': 2560, '4k': 3840, '8k': 7680 }[String(item.resolution).toLowerCase()] ?? number(item.resolution, 64, 7680), counting = item.counter && typeof item.counter === 'object' ? item.counter as Record<string, unknown> : item.counter ? { way: item.counter } : undefined;
  if (item.resolution !== undefined && !sharpness) return 'resolution must be 720p, 1080p, 1440p, 4k, 8k or the longest side in pixels, up to 7680';
  const under = item.under === undefined ? undefined : number(item.under, 0.05, 4000);
  if (item.under !== undefined && !under) return 'under must be the most megabytes of the file';
  const told = item.tags && typeof item.tags === 'object' ? item.tags as Record<string, unknown> : undefined, tags: NonNullable<EditRequest['tags']> = {};
  for (const key of ['title', 'artist', 'album', 'comment'] as const) if (typeof told?.[key] === 'string') tags[key] = (told[key] as string).trim().slice(0, 300);
  if (told?.cover !== undefined) { const cover = read.video(told.cover); if (!cover || !isPicture(cover)) return 'a cover needs the id of a picture, such as P1'; tags.cover = cover; }
  const name = typeof item.name === 'string' ? item.name.normalize('NFKC').replace(/\.(awebp|[a-z0-9]{2,4})$/i, '').replace(/[^\p{L}\p{M}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return {
    tool: 'edit', name: `${name || (isStill(format) ? 'picture' : 'video')}.${format}`, format, parts, fit: item.fit === 'pad' ? 'pad' : 'crop',
    ...(shape ? { shape } : {}), ...(size ? { size } : {}), mute: item.mute === true, ...(zooms?.length ? { zooms } : {}), ...(portrait ? { portrait } : {}), ...(item.onBeat === true ? { onBeat: true } : {}), fade: number(item.fade, 0, 5) ?? 0,
    tighten: item.tighten === true, captions: item.captions === true || item.captions === 'words' || Boolean(lines) || isWords(format), words: item.captions === 'words', captionPlace: item.captionPlace === 'top' || item.captionPlace === 'middle' ? item.captionPlace : 'bottom', ...(lines ? { lines } : {}), ...(styled ? { styled } : {}),
    texts, hide, ...(song || tune ? { music: { ...(song ? { video: song } : { style: tune! }), volume: number(track!.volume, 0, 2) ?? (song ? 0.2 : 0.35), duck: track!.duck !== false } } : {}),
    focus, overlays, pitch: number(item.pitch, -12, 12) ?? 0, level: item.level === true, outline: item.outline === true,
    turn, ...(oneOf(item.flip, ['horizontal', 'vertical'] as const) ? { flip: item.flip as 'horizontal' | 'vertical' } : {}), ...(look ? { look } : {}), ...(keyColour ? { key: { colour: channels(keyColour), width: number(keyed!.width, 0.1, 1.5) ?? 0.5 } } : {}),
    ...(change ? { transition: { style: change, seconds: number(changes!.seconds, 0.1, 3) ?? 0.6 } } : {}), steady: item.steady === true, deinterlace: item.deinterlace === true, withs, ...(place ? { place } : {}), wave: item.wave === true ? 'bars' : oneOf(item.wave, WAVES) ?? false, ...(marked ? { mark: places! } : {}),
    ...(flat || four ? { flatten: flat ?? 'colour' } : {}), ...(four ? { corners: four } : {}), erase, panorama: item.panorama === true, ...(item.stack === undefined ? {} : { stack: item.stack as Stack }), mask: item.cutout !== undefined && typeof item.cutout === 'object' && (item.cutout as Record<string, unknown>).mask === true, ...(oneOf(item.style, ['sketch', 'cartoon', 'painting', 'edges', 'normal'] as const) ? { style: item.style as Style } : {}),
    each: item.each === true, clean: item.clean === true, ...(oneOf(item.keep, ['voice', 'music'] as const) ? { keep: item.keep as 'voice' | 'music' } : {}), ...(oneOf(item.effect, ['robot', 'echo', 'phone'] as const) ? { effect: item.effect as 'robot' | 'echo' | 'phone' } : {}), bass: number(item.bass, -12, 12) ?? 0, treble: number(item.treble, -12, 12) ?? 0, bleeps,
    made, sounds, voice, more, straighten: number(item.straighten, -45, 45) ?? 0, lens: number(item.lens, -1, 1) ?? 0, ...(view ? { view: { yaw: number(view.yaw, -360, 360) ?? 0, pitch: number(view.pitch, -90, 90) ?? 0, zoom: number(view.zoom, 0.4, 6) ?? 1 } } : {}), borders: item.borders === true,
    trail: number(item.trail, 0, 1) ?? 0, smooth: item.smooth === true, ...(item.calmFlashes === true ? { calmFlashes: true } : {}), ...(item.progress ? { progress: colourOf(item.progress) ?? '#ff3b30' } : {}), ...(counting ? { counter: { way: counting.way === 'down' ? 'down' as const : 'up' as const, place: counting.place === 'bottom' || counting.place === 'middle' ? counting.place : 'top' as const } } : {}),
    ...(number(item.fps, 1, 120) ? { fps: item.fps as number } : {}), ...(sharpness ? { longest: sharpness } : {}), ...(under ? { under: Math.floor(under * 1e6) } : {}), ...(number(item.split, 1, 7200) ? { split: item.split as number } : {}), ...(number(item.every, 0.05, 3600) ? { every: item.every as number } : {}),
    ...(sheet ? { sheet: { count: Math.round(number(sheet.count, 2, 100) ?? 12), columns: Math.round(number(sheet.columns, 1, 12) ?? 4) } } : {}), ...(number(item.captionWords, 1, 12) ? { captionWords: Math.round(item.captionWords as number) } : {}), ...(Object.keys(tags).length ? { tags } : {}), copy: item.copy === true,
    ...(cut ? { cutout: cut } : {}), ...(behind ? { background: behind.startsWith('#') ? behind.toLowerCase() : behind === 'transparent' || behind === 'blur' ? behind : read.video(behind)! } : {}),
  };
}

export interface SourceFacts { duration: number; width: number; height: number; fps: number; hasSound: boolean }
/** Stretches of a recording with nothing to hear. */
export interface Span { start: number; end: number }
export interface PlannedPart extends Placed { region: Region; frames: number; first: boolean; card?: Card; reverse?: boolean; hold?: number; move?: Move; deep?: boolean; say?: EditText }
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
  const sources: SourceFacts[] = [], cut: Array<Omit<PlannedPart, 'at' | 'frames'>> = [];
  let removed = 0;
  for (const part of edit.parts) {
    const more = { ...(part.card ? { card: part.card } : {}), ...(part.reverse ? { reverse: true } : {}), ...(part.hold ? { hold: part.hold } : {}), ...(part.move ? { move: part.move } : {}), ...(part.deep ? { deep: true } : {}), ...(part.say ? { say: part.say } : {}) };
    if (part.card) { cut.push({ start: 0, end: part.end!, video: CARD, speed: 1, region: [0, 0, 1, 1], first: true, ...more }); continue; }
    const facts = factsOf(part.video);
    if (!facts) throw new Error(`${part.video} is not available in this conversation.`);
    const start = part.start ?? 0, end = Math.min(part.end ?? facts.duration, facts.duration);
    if (start >= facts.duration - 0.02) throw new Error(`${part.video} is only ${facts.duration.toFixed(1)} seconds long, so nothing starts at ${start.toFixed(1)} seconds.`);
    if (part.hold) { sources.push(facts); cut.push({ start, end: start + part.hold, video: part.video, speed: 1, region: part.region ?? [0, 0, 1, 1], first: true, ...more }); continue; }
    const kept = edit.tighten ? without(start, end, quietOf(part.video)) : [{ start, end }];
    removed += end - start - kept.reduce((sum, span) => sum + span.end - span.start, 0);
    sources.push(facts);
    // A sliding speed becomes short pieces; only the very first of a part may take a change between shots.
    const paced = kept.flatMap(span => part.speedTo ? ramped(span.start, span.end, part.speed * (part.speedTo / part.speed) ** ((span.start - start) / (end - start)), part.speed * (part.speedTo / part.speed) ** ((span.end - start) / (end - start))) : [{ ...span, speed: part.speed }]);
    (part.reverse ? paced.reverse() : paced).forEach((span, i) => cut.push({ ...span, video: part.video, region: part.region ?? [0, 0, 1, 1], first: !i, ...more }));
  }
  if (!cut.length) throw new Error('Nothing is left after the quiet parts are taken out.');
  if (edit.beats?.length) cut.splice(0, cut.length, ...onBeats(cut, edit.beats));
  const fps = edit.fps ?? (isLoop(edit.format) ? 12 : rateOf(sources)), parts: PlannedPart[] = [];
  let exact = 0, frame = 0;
  for (const span of cut) {
    exact += (span.end - span.start) / span.speed;
    const next = Math.max(frame + 1, Math.round(exact * fps));
    parts.push({ ...span, at: frame / fps, frames: next - frame });
    frame = next;
  }
  // The first part that has a picture decides the size; sound recordings have none.
  const seen = edit.parts.filter(part => !part.card).map(part => ({ part, facts: factsOf(part.video)! })).find(item => item.facts.width > 0);
  let width = 0, height = 0;
  const drawn = !seen && (edit.wave || edit.parts.some(part => part.card) || edit.withs.length > 0);
  if (seen || drawn) {
    if (seen) {
      const [, , w, h] = seen.part.region ?? [0, 0, 1, 1];
      width = seen.facts.width * w; height = seen.facts.height * h;
      if (edit.turn % 180) [width, height] = [height, width];
    } else [width, height] = !edit.shape ? [1920, 1080] : edit.shape >= 1 ? [1080 * edit.shape, 1080] : [1080, 1080 / edit.shape];
    // A view into a round picture is as fine as that part of it, in a common shape.
    if (edit.view && seen) { width = Math.min(3840, Math.max(640, width / 2)); height = width * 9 / 16; }
    if (edit.size) [width, height] = edit.size;
    else if (edit.shape) {
      // Cropping keeps the largest area of the shape; padding keeps the whole picture. Neither invents pixels.
      const wider = width / height > edit.shape;
      if (wider === (edit.fit === 'crop')) width = height * edit.shape; else height = width / edit.shape;
    }
    // A moving picture without sound is large for what it shows, so it stays small unless a size was asked for.
    // Written cards stay sharp beside a small photo or clip.
    if (!edit.size && !edit.longest && !edit.under && isFilm(edit.format) && edit.parts.some(part => part.card)) { const grow = Math.max(1, 1080 / Math.min(width, height)); width *= grow; height *= grow; }
    const side = Math.max(width, height), scale = edit.longest ? edit.longest / side : Math.min(1, (isLoop(edit.format) ? edit.size ? 1920 : 480 : 7680) / side);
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
