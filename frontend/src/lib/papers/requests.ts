/**
 * What an answer may ask to be done with the PDFs and pictures of this conversation, read strictly. The answer was
 * written after reading untrusted documents, so a request can only name files the person attached here, and it can only
 * make new files: nothing is sent, and no original is changed.
 */
import type { PdfJob, Region, Stamp } from './engine';

export type PaperFormat = 'pdf' | 'xlsx' | 'csv' | 'docx' | 'md' | 'txt' | 'png' | 'jpg' | 'json' | 'bib' | 'ris' | 'tex';
export interface PaperRequest { name: string; format: PaperFormat; job: PdfJob; dpi?: number; searchable?: boolean; language?: string }
export const PAPERS_PER_ANSWER = 10;

const BLOCK = /(?:^|\n)[ \t]*(`{3,}|~{3,})[ \t]*xroga-paper[^\n]*\n([\s\S]*?)(?:\n[ \t]*\1[ \t]*(?=\n|$)|$)/g;
const PLACES = new Set(['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']);
type Raw = Record<string, unknown>;
const rows = (value: unknown): Raw[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter((one): one is Raw => !!one && typeof one === 'object' && !Array.isArray(one));
const text = (value: unknown, most: number) => (typeof value === 'string' && value.trim() ? value.slice(0, most) : undefined);
const within = (value: unknown, least: number, most: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : undefined);
const pages = (value: unknown) => (typeof value === 'number' ? String(value) : Array.isArray(value) ? value.join(',').slice(0, 2000) : text(value, 2000));
const fileId = (value: unknown) => (typeof value === 'string' && /^[FP]\d{1,3}$/i.test(value.trim()) ? value.trim().toUpperCase() : undefined);
const region = (value: unknown): Region | undefined => {
  if (!Array.isArray(value) || value.length !== 4 || value.some((one) => typeof one !== 'number' || !Number.isFinite(one))) return;
  const [x, y, w, h] = value as Region;
  return x >= 0 && y >= 0 && x < 1 && y < 1 && w > 0 && h > 0 ? [x, y, Math.min(w, 1 - x), Math.min(h, 1 - y)] : undefined;
};
/** A part that is given but cannot be read is said, never left out in silence. */
class Unreadable extends Error {}
const need = <T>(value: T | undefined, why: string): T => { if (value === undefined) throw new Unreadable(why); return value; };
const maybe = (values: Raw) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

function stampOf(raw: Raw): Stamp {
  const at = Array.isArray(raw.at) && raw.at.length >= 2 && raw.at.length <= 4 && raw.at.every((one) => typeof one === 'number' && one >= 0 && one <= 1) ? raw.at as number[] : undefined;
  if (raw.at !== undefined && !at) throw new Unreadable('the place of a stamp is [x, y] or [x, y, width, height] as shares of the page, from the top left');
  const words = text(raw.text, 2000), picture = raw.picture === undefined ? undefined : need(fileId(raw.picture), 'a stamped picture is named by its id, such as P1');
  if (!words && !picture) throw new Unreadable('a stamp needs text or a picture');
  const place = typeof raw.place === 'string' ? raw.place.toLowerCase().replace(/\s+/g, '-').replace(/^middle$/, 'center') : undefined;
  if (place && !PLACES.has(place)) throw new Unreadable(`"${place}" is not a place: ${[...PLACES].join(', ')}`);
  return maybe({ text: picture ? undefined : words, picture, pages: pages(raw.pages), at, place, after: text(raw.after, 200), above: text(raw.above, 200), nth: within(raw.nth, 1, 500), each: raw.each === true || undefined, size: within(raw.size, 4, 200), width: within(raw.width, 0.02, 1),
    color: /^#[\da-f]{6}$/i.test(String(raw.color)) ? raw.color : undefined, opacity: within(raw.opacity, 0.05, 1), angle: within(raw.angle, -180, 180), bold: raw.bold === true || undefined, watermark: raw.watermark === true || undefined }) as Stamp;
}

function one(raw: Raw): PaperRequest {
  const given = text(raw.name, 90)?.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'document.pdf', ending = /\.(pdf|xlsx|csv|docx|md|txt|png|jpe?g|json|bib|ris|tex)$/i.exec(given)?.[1]?.toLowerCase();
  const format = (ending === 'jpeg' ? 'jpg' : ending ?? 'pdf') as PaperFormat, name = `${given.replace(/\.\w{2,4}$/, '') || 'document'}.${format}`;
  const parts = rows(raw.parts ?? (raw.file ? { file: raw.file, pages: raw.pages } : undefined)).map((part) => maybe({ file: need(fileId(part.file), 'each part names a file by its id, such as F1'), pages: pages(part.pages) }) as { file: string; pages?: string });
  if (!parts.length) throw new Unreadable('it names no file; give parts such as [{"file":"F1"}]');
  if (parts.length > 200) throw new Unreadable('it has more than 200 parts');
  const fill = raw.fill && typeof raw.fill === 'object' && !Array.isArray(raw.fill) ? Object.fromEntries(Object.entries(raw.fill as Raw).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)).slice(0, 500).map(([key, value]) => [key, typeof value === 'boolean' ? value : String(value).slice(0, 5000)])) : undefined;
  const hide = rows(raw.hide).flatMap((item) => {
    if (item.at !== undefined) return [maybe({ at: need(region(item.at), 'a place to hide is [x, y, width, height] as shares of the page'), pages: pages(item.pages) })];
    const words = Array.isArray(item.words) ? item.words.map((word) => text(word, 300)).filter((word) => word !== undefined) : [need(text(item.words, 300), 'something to hide is given by its words or by at')];
    return words.map((word) => maybe({ words: word, pages: pages(item.pages) }));
  });
  const crop = raw.crop === undefined ? undefined : need(Array.isArray(raw.crop) ? { at: region(raw.crop) } : { at: region((raw.crop as Raw | null)?.at), pages: pages((raw.crop as Raw | null)?.pages) }, '');
  if (crop && !crop.at) throw new Unreadable('what to keep when cropping is [x, y, width, height] as shares of the page');
  const turn = (typeof raw.turn === 'number' ? [{ by: raw.turn } as Raw] : rows(raw.turn)).map((item) => { const by = Number(item.by); if (![90, 180, 270, -90].includes(by)) throw new Unreadable('pages turn by 90, 180 or 270 degrees'); return maybe({ by, pages: pages(item.pages) }); });
  const count = raw.numbers && typeof raw.numbers === 'object' ? raw.numbers as Raw : undefined;
  const each = raw.each === 'page' || raw.each === 'file' ? raw.each : typeof raw.each === 'number' && raw.each >= 1 ? Math.floor(raw.each) : undefined;
  if (raw.each !== undefined && !each) throw new Unreadable('each is "page", "file" or a number of pages');
  return { name, format, ...(raw.searchable === true ? { searchable: true } : {}), ...(text(raw.language, 60) ? { language: text(raw.language, 60) } : {}), ...(within(raw.dpi, 50, 400) ? { dpi: within(raw.dpi, 50, 400) } : {}), job: maybe({
    parts, fill: fill && Object.keys(fill).length ? fill : undefined, flat: raw.flat === true || undefined, turn: turn.length ? turn : undefined, crop, hide: hide.length ? hide : undefined, stamp: rows(raw.stamp).length ? rows(raw.stamp).map(stampOf) : undefined,
    numbers: raw.numbers === true ? true : count ? maybe({ from: within(count.from, 0, 1e6), text: text(count.text, 200), pages: pages(count.pages), place: PLACES.has(String(count.place)) ? count.place : undefined, size: within(count.size, 4, 72), color: /^#[\da-f]{6}$/i.test(String(count.color)) ? count.color : undefined }) : undefined,
    paper: text(raw.paper, 20), perSheet: within(raw.perSheet, 1, 16), smaller: raw.smaller === 'most' ? 'most' : raw.smaller === true || undefined, each, title: text(raw.title, 200) }) as PdfJob };
}

/** The files an answer wants made, why any of them cannot be read, and the answer without its request blocks. */
export function readPaperRequests(answer: string): { requests: PaperRequest[]; refused: string[]; text: string } {
  const requests: PaperRequest[] = [], refused: string[] = [];
  const left = answer.replace(BLOCK, (_whole, _fence: string, body: string) => {
    let list: Raw[];
    try { const parsed = JSON.parse(body) as { files?: unknown } | unknown[]; list = rows(Array.isArray(parsed) ? parsed : parsed.files ?? parsed); } catch { refused.push('the request was not complete JSON'); return ''; }
    for (const raw of list) {
      if (requests.length >= PAPERS_PER_ANSWER) { refused.push(`only ${PAPERS_PER_ANSWER} files are made at a time`); break; }
      try { requests.push(one(raw)); } catch (error) { if (!(error instanceof Unreadable)) throw error; refused.push(`${text(raw.name, 90) ?? 'a file'}: ${error.message}`); }
    }
    return '';
  });
  return { requests, refused, text: left.replace(/\n{3,}/g, '\n\n').trim() };
}
