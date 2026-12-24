/**
 * Reading a document so that an answer can say where each thing stands. A PDF keeps its page numbers and says which
 * pages could not be read; a Word file keeps its headings, lists and tables. A document too long to send whole gives the
 * passages that bear on the question, from all of it, each with its page and heading; it used to lose its whole end.
 * The ideas are MinerU's (each page stands or fails alone), GROBID's (the structure is evidence) and PaperQA's (ranked
 * passages, checked quotes). The code is Xroga's.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { setImmediate as othersFirst } from 'node:timers/promises';
import { CSV_CHARS } from './dataEngine.js';
import { relevantPassages } from './pagePassages.js';

interface Item { str: string; width?: number; transform: number[] }
interface Page { pageNumber: number; getTextContent(options: object): Promise<{ items: Item[] }> }
type Parse = (data: Uint8Array, options: { max: number; pagerender: (page: Page) => Promise<string> }) => Promise<{ numpages: number }>;
// The package root runs demo code when loaded, so its reader is loaded directly.
const parse = createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js') as Parse;

/** The lines of a page. Words set far apart on one line are cells of a table, and stay apart. */
function linesOf(items: readonly Item[]): string {
  let text = '', y: number | undefined, end = 0;
  for (const item of items) {
    const size = Math.abs(item.transform[0] || item.transform[3] || 10), x = item.transform[4]!, gap = x - end;
    if (y !== undefined && Math.abs(item.transform[5]! - y) > size * 0.3) text += '\n';
    else if (y !== undefined && gap > size * 1.5) text += ' | ';
    else if (y !== undefined && gap > size * 0.15 && !/\s$/.test(text) && !/^\s/.test(item.str)) text += ' ';
    text += item.str;
    y = item.transform[5]!;
    end = x + (item.width ?? 0);
  }
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

/** The text of a PDF with a mark before each page. '' when no page holds readable text, as in a scan. */
export async function pdfText(bytes: Uint8Array, max = 0): Promise<string> {
  const pages = new Map<number, string>();
  // The reader misreads a Node Buffer and reports a broken file. A plain byte array reads correctly.
  const { numpages } = await parse(Uint8Array.from(bytes), { max, pagerender: async (page) => {
    // Reading is heavy work on the thread every request shares, so other people's requests go in between pages.
    await othersFirst();
    // One page that cannot be read does not lose the others.
    const text = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false }).then((content) => linesOf(content.items), () => '');
    pages.set(page.pageNumber, text);
    return '';
  } });
  if (![...pages.values()].some(Boolean)) return '';
  const read = max > 0 ? Math.min(max, numpages) : numpages;
  const parts: string[] = [], blank: number[] = [];
  for (let page = 1; page <= read; page++) {
    const text = pages.get(page);
    if (text) parts.push(`[Page ${page}]\n${text}`); else blank.push(page);
  }
  if (blank.length) parts.push(`[no readable text on ${blank.length === 1 ? 'page' : 'pages'} ${blank.slice(0, 60).join(', ')}${blank.length > 60 ? ' and others' : ''}: a picture, a scan or an empty page. Say so if the answer may be there.]`);
  if (read < numpages) parts.push(`[the file has ${numpages} pages; only the first ${read} were read]`);
  return parts.join('\n\n');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/<w:(?:tab|br|cr)\b[^>]*\/>/g, ' ').replace(/<w:(?:delText|instrText)\b[^>]*>[\s\S]*?<\/w:(?:delText|instrText)>/g, '')
  .replace(/<[^>]+>/g, '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, decimal: string, hex: string, name: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
  }).replace(/\s+/g, ' ').trim();

/** The text of a Word document's main part: a line a paragraph, # before headings, - before list items, | between cells. */
export function wordText(xml: string): string {
  const lines: string[] = [];
  let cells: string[] | undefined;
  for (const found of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:tr(?:\s[^>]*)?>|<w:tc(?:\s[^>]*)?>|<\/w:tr>/g)) {
    const [tag, body] = found;
    if (tag.startsWith('<w:tr')) { cells = []; continue; }
    if (tag.startsWith('<w:tc')) { cells?.push(''); continue; }
    if (tag === '</w:tr>') { if (cells?.some(Boolean)) lines.push(cells.join(' | ')); cells = undefined; continue; }
    const text = plain(body ?? '');
    if (!text) continue;
    if (cells?.length) { cells[cells.length - 1] = [cells.at(-1), text].filter(Boolean).join(' '); continue; }
    const style = /<w:pStyle\s[^>]*w:val="([^"]+)"/.exec(body!)?.[1] ?? '';
    const level = /^heading\s*([1-6])$/i.exec(style)?.[1] ?? (/^title$/i.test(style) ? '1' : undefined);
    lines.push(level ? `${'#'.repeat(Number(level))} ${text}` : /<w:numPr\b/.test(body!) ? `- ${text}` : text);
  }
  return lines.join('\n');
}

const PAGE = /^\[(Page|Slide) (\d+)\]$/i;
const HEADING = /^(?:#{1,6} (.{2,120})|((?:\d+(?:\.\d+){0,3}\.?|[IVX]+\.|Appendix [A-Z])\s+\p{Lu}.{1,100})|(\p{Lu}[\p{Lu}\s&-]{4,60}))$/u;

/** Where each passage stands: its page and the heading above it. */
export function placesOf(parts: readonly string[]): string[] {
  let page = '', heading = '';
  return parts.map((part) => {
    const at = [page, heading && `“${heading}”`].filter(Boolean).join(', ');
    let own: string | undefined;
    for (const line of part.split('\n')) {
      const text = line.trim(), turned = PAGE.exec(text), titled = HEADING.exec(text);
      if (turned) page = `${turned[1]!.toLowerCase()} ${turned[2]}`;
      if (titled && !/[.,;]$/.test(text)) heading = (titled[1] ?? titled[2] ?? titled[3])!.trim();
      // A passage that opens with its own page mark needs no other.
      own ??= turned ? '' : text ? at : undefined;
    }
    return own ?? at;
  });
}

export interface ReadDocument { name: string; text: string }

/**
 * The part of each document that is sent. Short ones are sent whole, and what they leave is shared by the long ones.
 * A document attached twice is read once.
 */
export function documentEvidence(documents: readonly ReadDocument[], question: string, budget: number): string[] {
  const seen = new Map<string, string>();
  const out = documents.map((document) => {
    if (document.text.length < 200) return document.text;
    const digest = createHash('sha256').update(document.text.replace(/\s+/g, ' ')).digest('hex');
    const same = seen.get(digest);
    if (same !== undefined) return `[The same content as ${same}. It is one source, not two.]`;
    seen.set(digest, document.name);
    return document.text;
  });
  let room = budget, waiting = out.map((_, index) => index).sort((a, b) => out[a]!.length - out[b]!.length);
  while (waiting.length) {
    const index = waiting[0]!, share = Math.floor(room / waiting.length), text = out[index]!;
    if (text.length > share) {
      const note = `[Part of a long document: its opening and the passages closest to the question, with where they stand. Other parts are not shown; say so if the answer may be there.]\n`;
      out[index] = share > note.length * 2 ? note + relevantPassages(text, question, share - note.length, placesOf) : text.slice(0, Math.max(0, share));
    }
    room -= out[index]!.length;
    waiting = waiting.slice(1);
  }
  return out;
}

/** What quotations are checked against: a data file's rows count too, though only some are shown. Undefined when a table is too long to hold whole, since a true quotation could then look false. */
export function quoteSources(texts: readonly string[], tables: ReadonlyArray<{ csv: string }> = []): string[] | undefined {
  return tables.some((table) => table.csv.length > CSV_CHARS) ? undefined : [...texts, ...tables.map((table) => table.csv)];
}

const bare = (text: string) => text.toLowerCase().normalize('NFKC').replace(/\[(?:page|slide) \d+\]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Words shown as a quotation must be in the source. One that is not keeps its words and loses its quotation marks, so
 * it reads as Xroga's wording and not as the document's. Short ones are names and terms, not quotations.
 */
export function honestQuotes(answer: string, sources: readonly string[]): { answer: string; changed: number } {
  let changed = 0, whole: string | undefined;
  const next = answer.replace(/“([^“”\n]{1,1200})”/g, (all, quote: string) => {
    if ((quote.match(/[\p{L}\p{N}]+/gu) ?? []).length < 6) return all;
    whole ??= bare(sources.join('\n'));
    // Words left out are shown with dots; every piece around them must be there.
    const held = quote.split(/\[?(?:\.\.\.|…)\]?/).map(bare).filter(Boolean).every((piece) => whole!.includes(piece));
    if (held) return all;
    changed++;
    return quote;
  });
  return { answer: next, changed };
}
