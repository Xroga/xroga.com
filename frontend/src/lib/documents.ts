/**
 * A large document is read on the reader's own computer, so only its words (or, for a scanned PDF,
 * pictures of its pages) travel with the message. The file itself is not uploaded or stored.
 */
import { EPUB_PART, epubText, odfText, rtfText, wordText } from './officeText';
import { linesOf, pagesText, type Item, type Line } from './pdfLayout';

export { wordText };

const PAGE_SIDE = 1600;

export type DocumentKind = 'pdf' | 'docx' | 'epub' | 'odf' | 'rtf' | 'text';

export function documentKind(file: Pick<File, 'type' | 'name'>): DocumentKind | undefined {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.type.includes('wordprocessingml') || /\.docx$/i.test(file.name)) return 'docx';
  if (/\.epub$/i.test(file.name) || file.type.includes('epub')) return 'epub';
  if (/\.od[tps]$/i.test(file.name) || file.type.includes('opendocument')) return 'odf';
  if (/\.rtf$/i.test(file.name) || /\/rtf\b/.test(file.type)) return 'rtf';
  if (file.type.startsWith('text/') || /json|markdown|csv|xml/i.test(file.type) || /\.(txt|md|csv|tsv|json|jsonl|ndjson|log)$/i.test(file.name)) return 'text';
  return undefined;
}

/** A file of rows: answers about it are calculated, so all of it is needed and not only its start. */
export const isTable = (name: string) => /\.(csv|tsv|jsonl|ndjson|json|xlsx)$/i.test(name.replace(/ \(text\)\.txt$/, ''));
/** What the server can calculate from, before and after packing. */
const TABLE_BYTES = 60 * 1024 * 1024;

/** A large table packed whole, to about a fifth of its size. Undefined when it is too large, or this browser cannot pack. */
export async function packedTable(file: File, room: number): Promise<File | undefined> {
  if (!isTable(file.name) || /\.xlsx$/i.test(file.name) || file.size > TABLE_BYTES || typeof CompressionStream === 'undefined') return undefined;
  const packed = await new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return packed.size <= room ? new File([packed], file.name, { type: 'application/gzip' }) : undefined;
}

/** The text kept from a document, saying plainly when it is only the start of it. */
export function textFile(name: string, text: string, limit: number, readNote = ''): File {
  const cut = text.length > limit;
  const note = [readNote, cut ? `Only the first ${limit} characters are included; the rest of the file has not been read.` : ''].filter(Boolean).join(' ');
  return new File([note ? `[${note}]\n\n` : '', cut ? text.slice(0, limit) : text], `${name} (text).txt`, { type: 'text/plain' });
}

/** A page with hardly any words is a scan when something is drawn on it, and only then is a picture of it worth sending. */
const isWordless = (text: string) => text.replace(/\s+/g, '').length < 20;
/** Every picture in a PDF is named so in its plain bytes, so a PDF without one is never opened here. */
export async function holdsPictures(file: File): Promise<boolean> {
  const text = new TextDecoder('latin1').decode(await file.arrayBuffer());
  return /\/Subtype\s*\/Image\b/.test(text);
}

/** Which pages to send as pictures: the scanned ones, from the first, as far as there is room. */
export const pagesToDraw = (scanned: readonly number[], room: number): { drawn: number[]; left: number[] } => ({ drawn: scanned.slice(0, Math.max(0, room)), left: scanned.slice(Math.max(0, room)) });

const NUMBERED = /\b(fig(?:ure|\.)?|table|chart|diagram|scheme|plate|abbildung|abb\.|tabelle|figura|tabla|tableau|tabela)\s*(\d{1,3})\b|(चित्र|तालिका|شکل|الشكل|جدول|الجدول|图|表|図)\s*(\d{1,3})/giu;
/** The pages a question points at: the one that holds "Figure 3", or one it names by number. A figure is seen, not only its caption read. */
export function pagesAsked(request: string, pages: readonly string[]): number[] {
  const found = new Set<number>();
  for (const [, word, number, other, count] of request.matchAll(NUMBERED)) {
    const kind = (word ?? other)!.toLowerCase(), name = word ? (/^fig/.test(kind) ? 'fig(?:ure|ura|\\.)?' : /^ab/.test(kind) ? 'abb(?:ildung|\\.)' : /^tab/.test(kind) ? 'tab(?:le|elle|la|leau|ela)' : kind) : kind;
    const caption = new RegExp(`^\\W*${name}\\s*${number ?? count}(?!\\d)\\s*[.:|–—-]?`, 'imu');
    const at = pages.findIndex((text) => caption.test(text));
    if (at >= 0) found.add(at + 1);
  }
  for (const [, number] of request.matchAll(/\b(?:page|p\.|seite|página|पेज|पृष्ठ|صفحہ|صفحة)\s*(\d{1,4})\b/giu)) if (Number(number) >= 1 && Number(number) <= pages.length) found.add(Number(number));
  return [...found].slice(0, 4);
}
/** Whether the question is about what is drawn. */
const LOOKS = /\b(?:images?|pictures?|photos?|figures?|diagrams?|charts?|graphs?|screenshots?|logos?|drawings?|signatures?|stamps?|bild(?:er)?|im[aá]gen(?:es)?|gr[aá]ficos?|sch[eé]mas?)\b|तस्वीर|फ़?ोटो|चित्र|تصویر|تصاویر|صورة|صور|图片|图表|写真/iu;

/** A smaller PDF is read by the server; what it cannot read, the scanned pages, goes along as pictures. */
export async function withScannedPages(file: File, pictures: number, request = ''): Promise<File[]> {
  try { return pictures > 0 && (request.search(NUMBERED) >= 0 || await holdsPictures(file)) ? await pdfFiles(file, Infinity, pictures, file, request) : [file]; }
  // The server opens it once more and says what is wrong with it.
  catch { return [file]; }
}

/** The pictures inside a Word or PowerPoint file, when it has hardly any words or the question is about what is shown. */
export async function withInnerPictures(file: File, pictures: number, request = ''): Promise<File[]> {
  if (pictures < 1 || !/\.(?:docx|pptx)$/i.test(file.name)) return [file];
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const media = Object.values(zip.files).filter((entry) => /^(?:word|ppt)\/media\/[^/]+\.(?:png|jpe?g|webp|gif)$/i.test(entry.name));
    if (!media.length) return [file];
    if (!LOOKS.test(request)) {
      const text = await Promise.all(Object.values(zip.files).filter((entry) => /^(?:word\/document|ppt\/slides\/slide\d+)\.xml$/.test(entry.name)).map((entry) => entry.async('string')));
      if (text.join('').replace(/<[^>]+>|\s+/g, '').length > 200) return [file];
    }
    // Lines and small ornaments say nothing.
    const read = (await Promise.all(media.slice(0, 60).map(async (entry) => ({ name: entry.name.slice(entry.name.lastIndexOf('/') + 1), blob: await entry.async('blob') })))).filter(({ blob }) => blob.size > 4_000)
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).slice(0, Math.min(pictures, 12));
    return [file, ...read.map(({ name, blob }) => new File([blob], `${file.name} ${name}`, { type: `image/${/jpe?g$/i.test(name) ? 'jpeg' : name.slice(name.lastIndexOf('.') + 1).toLowerCase()}` }))];
  } catch { return [file]; }
}

/** The words of the scanned pages, or undefined when there are none or the reader could not be loaded. */
async function scannedWords(pdfjs: typeof import('pdfjs-dist'), file: File, scanned: readonly number[], request: string) {
  if (!scanned.length) return undefined;
  try {
    const [{ ocrPages, ocrLanguages, ocrText, ocrNote }, { paintPage }] = await Promise.all([import('./papers/ocr'), import('./papers/engine')]);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const read = await ocrPages(bytes, scanned, (number, dpi) => paintPage(pdfjs, bytes, number, { dpi, type: 'image/png' }), { languages: ocrLanguages(`${request} ${file.name}`) });
    const pages = read.map((page) => ({ number: page.number, sure: page.sure, text: ocrText(page) })).filter((page) => page.text.trim().length >= 20);
    return pages.length ? { pages, note: ocrNote(read, scanned.length) } : undefined;
  } catch { return undefined; }
}

async function pdfFiles(file: File, limit: number, pictures: number, whole?: File, request = ''): Promise<File[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  const pdf = await loading.promise;
  try {
    const lines: Line[][] = [];
    const scanned: number[] = [], wordless: number[] = [];
    let length = 0, read = 0;
    while (read < pdf.numPages && length < limit) {
      const page = await pdf.getPage(++read);
      const content = await page.getTextContent();
      const text = content.items.map(item => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
      if (isWordless(text)) wordless.push(read);
      // Past the room for pictures a page is only named, so it is not opened to see what is on it.
      if (isWordless(text) && (scanned.length > pictures || (await page.getOperatorList()).fnArray.some(op => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject || op === pdfjs.OPS.paintImageMaskXObject))) scanned.push(read);
      lines.push(linesOf(content.items.filter((item) => 'str' in item && item.str) as Item[], page.view));
      length += text.length;
      page.cleanup();
    }
    // The same reading as on the server: headings, columns, tables over two pages and words broken at a line's end.
    const { pages, every } = pagesText(lines);
    const parts = [...pages.map((text, index) => `[Page ${index + 1}]\n${text ?? ''}`), ...(every.length ? [`[every page also says: ${every.join(' / ').slice(0, 400)}]`] : [])];
    const asked = pagesAsked(request, pages.map((text) => text ?? '')).filter((page) => !wordless.includes(page));
    // Scanned pages are read here by character recognition, so their words travel as text. Pictures are still sent for what is to be seen.
    const recognised = await scannedWords(pdfjs, file, scanned, request);
    if (recognised) {
      for (const page of recognised.pages) parts[page.number - 1] = `[Page ${page.number}, a scan read by character recognition]\n${page.text}`;
      for (const page of recognised.pages) if (page.sure >= 80) { scanned.splice(scanned.indexOf(page.number), 1); wordless.splice(wordless.indexOf(page.number), 1); }
    }
    // A page still without words is shown as a picture instead.
    const words = wordless.length < read;
    // With no words anywhere, letters may be drawn as shapes: those pages are shown too.
    if (!words && !scanned.length) scanned.push(...wordless);
    const about = [read < pdf.numPages ? `Pages 1 to ${read} of ${pdf.numPages} were read.` : '', recognised?.note ?? ''].filter(Boolean).join(' ');
    // Where the server reads the file itself, what was recognised here goes beside it: the server has no way to see it.
    const beside = whole && recognised ? [new File([`[${recognised.note}]\n\n${recognised.pages.map((page) => `[Page ${page.number}]\n${page.text}`).join('\n\n')}`.slice(0, 200_000)], `${file.name} (scanned pages).txt`, { type: 'text/plain' })] : [];
    if ((!scanned.length && !asked.length) || pictures - beside.length < 1) return [whole ?? textFile(file.name, parts.join('\n\n'), limit, about), ...beside];
    // The words travel as one file; beside them, or instead of them, the pages that are only pictures.
    // A place is kept for the words, and one for the note that names the pages left out where the words cannot carry it.
    const room = pictures - (words ? 1 : 0) - beside.length;
    const shown = asked.slice(0, Math.max(0, room));
    const { drawn, left } = pagesToDraw(scanned, (scanned.length > room - shown.length && !(words && !whole) ? room - 1 : room) - shown.length), images: File[] = [];
    const note = [about, drawn.length ? `Pages ${drawn.join(', ')} are scans, attached as pictures.` : '', shown.length ? `Page ${shown.join(', ')} is attached as a picture too.` : '', left.length ? `These scanned pages were not read, so say so if the answer may be there: ${left.slice(0, 200).join(', ')}.` : ''].filter(Boolean).join(' ');
    if (words && whole) images.push(whole);
    images.push(...beside);
    if (words && !whole) images.push(textFile(file.name, parts.join('\n\n'), limit, note));
    else if (left.length) images.push(new File([`[${file.name}: ${note}]`], `${file.name} (pages).txt`, { type: 'text/plain' }));
    for (const number of [...shown, ...drawn]) {
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_SIDE / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser cannot draw PDF pages.');
      await page.render({ canvasContext: context, viewport }).promise;
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
      if (blob) images.push(new File([blob], `${file.name} page ${number} of ${pdf.numPages}.jpg`, { type: 'image/jpeg' }));
      page.cleanup();
    }
    return images;
  } finally {
    await loading.destroy();
  }
}

/** What to send in place of a large document: at most `limit` characters, or at most `pictures` page images. */
export async function readDocument(file: File, kind: DocumentKind, limit: number, pictures: number, request = ''): Promise<File[]> {
  try {
    if (kind === 'pdf') return await pdfFiles(file, limit, pictures, undefined, request);
    if (kind === 'docx') {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(await file.arrayBuffer()), part = (name: string) => zip.file(`word/${name}.xml`)?.async('string');
      const main = await part('document');
      if (!main) throw new Error('no document inside');
      const [footnotes, endnotes, comments] = await Promise.all([part('footnotes'), part('endnotes'), part('comments')]);
      const [, ...inner] = await withInnerPictures(file, pictures - 1, request);
      return [textFile(file.name, wordText(main, { footnotes, endnotes, comments }), limit), ...inner];
    }
    if (kind === 'epub' || kind === 'odf') {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const parts = new Map(await Promise.all(Object.values(zip.files).filter((entry) => (kind === 'epub' ? EPUB_PART : /^content\.xml$/).test(entry.name)).map(async (entry) => [entry.name, await entry.async('string')] as const)));
      const text = kind === 'epub' ? epubText(parts) : odfText(parts.get('content.xml') ?? '');
      if (!text) throw new Error('no document inside');
      return [textFile(file.name, text, limit)];
    }
    if (kind === 'rtf') return [textFile(file.name, rtfText(new TextDecoder('latin1').decode(await file.arrayBuffer())), limit)];
    // A character is at most four bytes, so this slice always holds `limit` characters when the file does.
    const slice = file.slice(0, limit * 4);
    const text = await slice.text();
    return [textFile(file.name, text, limit, file.size > slice.size ? 'This file is longer than the part included.' : '')];
  } catch (error) {
    const reason = error instanceof Error && /password/i.test(error.message) ? 'it is protected with a password' : 'it appears to be damaged or in another format';
    throw new Error(`${file.name} could not be opened because ${reason}.`);
  }
}
