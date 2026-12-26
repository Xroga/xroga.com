/**
 * Reading scanned pages on the person's own device: Tesseract (Apache-2.0) running in the browser, on the ordinary
 * processor, with nothing uploaded and nothing to pay for. What it does is what OCRmyPDF does around the same engine:
 * only pages without words are read, a crooked page is straightened, doubtful words are dropped and said, and the
 * original page can be given back with its words laid unseen over the picture, so that it can be searched and copied.
 */
import type { PageWords, Word } from './engine';
import { linesOf, type Item } from '../pdfLayout';

/** More than this in one go would keep a person waiting; the rest is named and can be asked for. */
export const OCR_PAGES = 40;
const DPI = 200;
/** Below this a “word” is mostly a speck, a line of a table or a fold in the paper. */
const SURE = 35;

const SCRIPTS: ReadonlyArray<[RegExp, string]> = [
  [/[ٹڈڑںھہے]|\burdu\b|اردو/i, 'urd'], [/[؀-ۿ]|\barabic\b/i, 'ara'], [/\bpersian\b|\bfarsi\b|فارسی/i, 'fas'],
  [/[ऀ-ॿ]|\bhindi\b/i, 'hin'], [/[ঀ-৿]|\bbengali\b|\bbangla\b/i, 'ben'], [/[਀-੿]|\bpunjabi\b/i, 'pan'],
  [/[஀-௿]|\btamil\b/i, 'tam'], [/[ఀ-౿]|\btelugu\b/i, 'tel'], [/[぀-ヿ]|\bjapanese\b/i, 'jpn'],
  [/[가-힯]|\bkorean\b/i, 'kor'], [/[一-鿿]|\bchinese\b/i, 'chi_sim'], [/[Ѐ-ӿ]|\brussian\b/i, 'rus'],
  [/[Ͱ-Ͽ]|\bgreek\b/i, 'ell'], [/[֐-׿]|\bhebrew\b/i, 'heb'], [/[฀-๿]|\bthai\b/i, 'tha'],
  [/\bfrench\b|français/i, 'fra'], [/\bgerman\b|deutsch/i, 'deu'], [/\bspanish\b|español/i, 'spa'], [/\bportuguese\b|português/i, 'por'],
  [/\bitalian\b|italiano/i, 'ita'], [/\bdutch\b|nederlands/i, 'nld'], [/\bturkish\b|türkçe/i, 'tur'], [/\bindonesian\b/i, 'ind'], [/\bvietnamese\b/i, 'vie'],
];
const BY_BROWSER: Record<string, string> = { ur: 'urd', ar: 'ara', fa: 'fas', hi: 'hin', mr: 'mar', ne: 'nep', bn: 'ben', pa: 'pan', ta: 'tam', te: 'tel', ja: 'jpn', ko: 'kor', zh: 'chi_sim', ru: 'rus', uk: 'ukr', el: 'ell', he: 'heb', th: 'tha', fr: 'fra', de: 'deu', es: 'spa', pt: 'por', it: 'ita', nl: 'nld', tr: 'tur', id: 'ind', vi: 'vie', pl: 'pol', sv: 'swe' };

/** Which languages to read in: the ones the request is written in or names, then the browser's own, and always English. */
export function ocrLanguages(words: string, browser: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages): string[] {
  const found = SCRIPTS.filter(([shape]) => shape.test(words)).map(([, code]) => code);
  // Urdu is written in the Arabic script; its own letters settle which of the two is meant.
  const asked = found.includes('urd') ? found.filter((code) => code !== 'ara') : found;
  const own = asked.length ? [] : browser.map((tag) => BY_BROWSER[tag.slice(0, 2).toLowerCase()]).filter((code): code is string => !!code);
  return [...new Set([...asked, ...own, 'eng'])].slice(0, 3);
}

export interface OcrPage extends PageWords { sure: number; pdf?: Uint8Array }
type Paint = (number: number, dpi: number) => Promise<{ bytes: Uint8Array; width: number; pixels: [number, number] }>;
/** A larger picture reads no better and can take more memory than a tab has. */
const SIDE = 3500;
interface OcrOptions { languages: readonly string[]; searchable?: boolean; signal?: AbortSignal; onProgress?: (text: string) => void; settings?: Record<string, unknown> }

const done = new Map<string, OcrPage>();
const keyOf = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))].slice(0, 12).map((one) => one.toString(16).padStart(2, '0')).join('');

/** The words of the given pages with their places, in points from the top left as the rest of the PDF tools have them. */
export async function ocrPages(bytes: Uint8Array, numbers: readonly number[], paint: Paint, options: OcrOptions): Promise<OcrPage[]> {
  const wanted = numbers.slice(0, OCR_PAGES), id = await keyOf(bytes), languages = [...options.languages];
  const key = (number: number) => `${id}:${number}:${languages.join('+')}:${options.searchable ? 'pdf' : ''}`;
  const out: OcrPage[] = [];
  let worker: import('tesseract.js').Worker | undefined;
  try {
    for (const number of wanted) {
      options.signal?.throwIfAborted();
      const kept = done.get(key(number));
      if (kept) { out.push(kept); continue; }
      options.onProgress?.(`Reading the scanned page ${number} (${out.length + 1} of ${wanted.length})…`);
      if (!worker) {
        // The package is CommonJS: some bundlers give its functions by name, others only on the default export.
        const found = await import('tesseract.js'), { createWorker } = (found as unknown as { default?: typeof found }).default ?? found;
        // The engine is served from this site; only the files of each language come from the public package mirror, once.
        const site = typeof window === 'undefined' ? {} : { workerPath: '/ocr/worker.min.js', corePath: '/ocr', workerBlobURL: false };
        worker = await createWorker(languages, 1, { ...site, ...options.settings });
      }
      let drawn = await paint(number, DPI);
      const longest = Math.max(...drawn.pixels);
      if (longest > SIDE) drawn = await paint(number, Math.floor((DPI * SIDE) / longest));
      // How large the picture really is, so that places come out in points and a searchable page keeps its size.
      const picture = drawn.bytes, scale = drawn.width / drawn.pixels[0];
      await worker.setParameters({ user_defined_dpi: String(Math.round(72 / scale)) });
      const image = typeof window === 'undefined' ? Buffer.from(picture) : new Blob([picture.slice()], { type: 'image/png' });
      const { data } = await worker.recognize(image, { rotateAuto: true }, { blocks: true, text: false, pdf: !!options.searchable });
      const words: Word[] = [];
      let sure = 0, count = 0, width = 0, height = 0;
      for (const block of data.blocks ?? []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) for (const word of line.words) {
        const { x0, y0, x1, y1 } = word.bbox;
        width = Math.max(width, x1 * scale); height = Math.max(height, y1 * scale);
        if (word.confidence < SURE || !/[\p{L}\p{N}\p{Sc}%.,:;!?()\-–—]/u.test(word.text)) continue;
        sure += word.confidence; count++;
        // One height for the whole line, so that words with and without tails stay in one row.
        const size = (line.bbox.y1 - line.bbox.y0) * scale * 0.82;
        words.push({ text: word.text, x: x0 * scale, y: line.bbox.y0 * scale, w: (x1 - x0) * scale, h: (line.bbox.y1 - line.bbox.y0) * scale, size });
      }
      const page: OcrPage = { number, width, height, words, sure: count ? Math.round(sure / count) : 0, ...(data.pdf ? { pdf: new Uint8Array(data.pdf) } : {}) };
      done.set(key(number), page);
      // A small store: the same file asked about again is not read again, and memory does not grow without end.
      if (done.size > 200) done.delete(done.keys().next().value!);
      out.push(page);
    }
  } finally { await worker?.terminate(); }
  return out;
}

/** The words as a PDF's own words are given, so that lines, columns and tables are read from a scan the same way. */
export function ocrItems(page: OcrPage, height = page.height): Item[] {
  // Right to left, the next word lies to the left, where no gap is seen: its space is given with the word.
  return page.words.map((word) => ({ str: /[\u0590-\u08FF]/.test(word.text) ? `${word.text} ` : word.text, width: word.w, transform: [word.size, 0, 0, word.size, word.x, height - word.y - word.size] }));
}

export const ocrText = (page: OcrPage): string => linesOf(ocrItems(page)).map((line) => line.text).join('\n');

/** What a person should know before trusting what was read. */
export function ocrNote(pages: readonly OcrPage[], asked: number): string {
  const weak = pages.filter((page) => page.sure < 70).map((page) => page.number);
  return [pages.length ? `${pages.length === 1 ? `Page ${pages[0]!.number} is a scan and was` : `${pages.length} scanned pages were`} read by character recognition on this device; check names and numbers against the pages.` : '',
    weak.length ? `Hard to read, so likely to hold mistakes: page${weak.length > 1 ? 's' : ''} ${weak.slice(0, 30).join(', ')}.` : '',
    asked > pages.length ? `${asked - pages.length} more scanned pages were not read this time.` : ''].filter(Boolean).join(' ');
}
