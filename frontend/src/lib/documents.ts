/**
 * A large document is read on the reader's own computer, so only its words (or, for a scanned PDF,
 * pictures of its pages) travel with the message. The file itself is not uploaded or stored.
 */
const PAGE_SIDE = 1600;

export type DocumentKind = 'pdf' | 'docx' | 'text';

export function documentKind(file: Pick<File, 'type' | 'name'>): DocumentKind | undefined {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.type.includes('wordprocessingml') || /\.docx$/i.test(file.name)) return 'docx';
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

/** The words of a Word document's main part: one line per paragraph, tabs between cells. */
export function wordText(xml: string): string {
  return xml
    .replace(/<w:tab\b[^>]*\/>|<\/w:tc>/g, '\t')
    .replace(/<w:br\b[^>]*\/>|<\/w:p>/g, '\n')
    .replace(/<w:(?:instrText|delText)\b[^>]*>[^<]*<\/w:(?:instrText|delText)>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The text kept from a document, saying plainly when it is only the start of it. */
export function textFile(name: string, text: string, limit: number, readNote = ''): File {
  const cut = text.length > limit;
  const note = [readNote, cut ? `Only the first ${limit} characters are included; the rest of the file has not been read.` : ''].filter(Boolean).join(' ');
  return new File([note ? `[${note}]\n\n` : '', cut ? text.slice(0, limit) : text], `${name} (text).txt`, { type: 'text/plain' });
}

async function pdfFiles(file: File, limit: number, pictures: number): Promise<File[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  const pdf = await loading.promise;
  try {
    const parts: string[] = [];
    let length = 0, read = 0;
    while (read < pdf.numPages && length < limit) {
      const page = await pdf.getPage(++read);
      const content = await page.getTextContent();
      const text = content.items.map(item => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
      parts.push(`[Page ${read}]\n${text}`);
      length += text.length;
      page.cleanup();
    }
    // A scanned PDF has hardly any words in it: its pages are shown as pictures instead.
    if (length >= read * 20 || pictures < 1) {
      return [textFile(file.name, parts.join('\n\n'), limit, read < pdf.numPages ? `Pages 1 to ${read} of ${pdf.numPages} were read.` : '')];
    }
    const shown = Math.min(pictures, pdf.numPages), images: File[] = [];
    for (let number = 1; number <= shown; number += 1) {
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
export async function readDocument(file: File, kind: DocumentKind, limit: number, pictures: number): Promise<File[]> {
  try {
    if (kind === 'pdf') return await pdfFiles(file, limit, pictures);
    if (kind === 'docx') {
      const { default: JSZip } = await import('jszip');
      const main = (await JSZip.loadAsync(await file.arrayBuffer())).file('word/document.xml');
      if (!main) throw new Error('no document inside');
      return [textFile(file.name, wordText(await main.async('string')), limit)];
    }
    // A character is at most four bytes, so this slice always holds `limit` characters when the file does.
    const slice = file.slice(0, limit * 4);
    const text = await slice.text();
    return [textFile(file.name, text, limit, file.size > slice.size ? 'This file is longer than the part included.' : '')];
  } catch (error) {
    const reason = error instanceof Error && /password/i.test(error.message) ? 'it is protected with a password' : 'it appears to be damaged or in another format';
    throw new Error(`${file.name} could not be opened because ${reason}.`);
  }
}
