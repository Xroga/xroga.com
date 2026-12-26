/**
 * Chat attachments — images (Grok vision) and docs (extract text → LLM).
 */

import type { ModelId } from './models.js';
import { boundedPublicGet, publicHttpsUrl } from '../security/egress/urlPolicy.js';
import { withoutCredentialLines } from './safeContext.js';
import { documentEvidence, pdfText } from './documentText.js';
import { EPUB_PART, epubText, odfText, rtfText, wordText } from './officeText.js';
import { dataKind, describeTable, openData, tableRows, type DataSession } from './dataFiles.js';
import type { DataFile } from './dataEngine.js';

export interface ChatAttachment {
  url: string;
  /** Set for an address written in the message; the page readers take over when it turns out to be no data. */
  linked?: 'file' | 'sheet';
  mimeType?: string;
  name?: string;
}

export interface PreparedAttachments {
  images: Array<{ url: string; mimeType: string; name: string }>;
  documents: Array<{ name: string; mimeType: string; text: string; chars: number }>;
  /** Concatenated doc text for prompts */
  documentBlock: string;
  hasImages: boolean;
  hasDocuments: boolean;
  /** The data files as tables to calculate from, only when asked for with keepData. The caller closes it. */
  data?: DataSession;
}

/** A small file is also shown whole beside its description; a larger one is read by calculating from it. */
const WHOLE_DATA_CHARS = 20_000;

const IMAGE_MIME = /^image\/(png|jpe?g|webp|gif)$/i;
function guessMime(att: ChatAttachment): string {
  if (att.mimeType?.trim()) return att.mimeType.trim();
  const name = (att.name || att.url.split('/').pop() || '').toLowerCase();
  if (/\.png$/i.test(name)) return 'image/png';
  if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
  if (/\.webp$/i.test(name)) return 'image/webp';
  if (/\.gif$/i.test(name)) return 'image/gif';
  if (/\.pdf$/i.test(name)) return 'application/pdf';
  if (/\.docx$/i.test(name)) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (/\.pptx$/i.test(name)) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (/\.xlsx$/i.test(name)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (/\.(odt|ods|odp)$/i.test(name)) return 'application/vnd.oasis.opendocument.text';
  if (/\.md$/i.test(name)) return 'text/markdown';
  if (/\.csv$/i.test(name)) return 'text/csv';
  if (/\.xlsx$/i.test(name)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (/\.json$/i.test(name)) return 'application/json';
  if (/\.txt$/i.test(name)) return 'text/plain';
  if (att.url.startsWith('data:')) {
    const m = att.url.match(/^data:([^;,]+)/);
    if (m) return m[1];
  }
  return 'application/octet-stream';
}

function isImageMime(mime: string): boolean {
  return IMAGE_MIME.test(mime) || mime === 'image/jpg';
}

function isTextishMime(mime: string, name: string): boolean {
  if (/^text\//i.test(mime)) return true;
  if (/json|markdown|csv|xml/i.test(mime)) return true;
  if (/\.(txt|md|csv|json|ts|tsx|js|jsx|css|html|log|yml|yaml|xml|ofx|qfx|qif|sta|mt940)$/i.test(name)) return true;
  return false;
}

const ALLOWED_ATTACHMENT_HOSTS = [
  'supabase.co',
  'storage.googleapis.com',
  'xroga.com',
  'githubusercontent.com',
  'blob.vercel-storage.com',
];

function assertSafeAttachmentUrl(url: string): void {
  if (url.startsWith('data:')) return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid attachment URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Attachment URL protocol not allowed');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)
  ) {
    throw new Error('Attachment URL host not allowed');
  }
  // Allow common storage hosts + any https (user uploads); block only private nets above
  void ALLOWED_ATTACHMENT_HOSTS;
}

async function fetchAsBuffer(url: string): Promise<Buffer> {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    if (comma < 0) throw new Error('Invalid data URL');
    const meta = url.slice(0, comma);
    const data = url.slice(comma + 1);
    if (/;base64/i.test(meta)) return Buffer.from(data, 'base64');
    return Buffer.from(decodeURIComponent(data), 'utf8');
  }
  assertSafeAttachmentUrl(url);
  publicHttpsUrl(url);
  return (await boundedPublicGet(url,{maxBytes:16*1024*1024,timeoutMs:20_000,maxRedirects:3})).bytes;
}

/** The text of a PDF with each page named, so an answer can say on which page something stands. */
async function extractPdfText(buf: Buffer): Promise<string> {
  try {
    return await pdfText(buf);
  } catch (err) {
    console.warn('[attachments] pdf-parse failed:', (err as Error).message);
    return '';
  }
}

const entity: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
/** Words of an Office part: one line per paragraph, a tab between cells, and a word split over several runs kept whole. */
function officeWords(xml: string): string {
  return xml
    .replace(/<w:(?:instrText|delText)\b[^>]*>[^<]*<\/w:(?:instrText|delText)>/g, '')
    .replace(/<w:tab\b[^>]*\/>|<\/w:tc>|<\/a:tc>/g, '\t').replace(/<[wa]:br\b[^>]*\/>|<\/[wa]:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => entity[name]!).replace(/\n\t/g, '\t').replace(/\n{3,}/g, '\n\n').trim();
}

/** The named parts of a ZIP, found through its own list, so files written by any program can be read. */
async function zipParts(buf: Buffer, wanted: RegExp): Promise<Map<string, string>> {
  const { inflateRawSync } = await import('zlib');
  const found = new Map<string, string>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > buf.length) {
    // A file cut short has lost its list; each part still carries its own name and size.
    for (let at = 0, room = 60 * 1024 * 1024; at + 30 <= buf.length && buf.readUInt32LE(at) === 0x04034b50;) {
      const size = buf.readUInt32LE(at + 18), nameEnd = at + 30 + buf.readUInt16LE(at + 26), start = nameEnd + buf.readUInt16LE(at + 28);
      const name = buf.toString('utf8', at + 30, nameEnd);
      if (!size || start + size > buf.length) break;
      if (wanted.test(name)) {
        const packed = buf.subarray(start, start + size), part = buf.readUInt16LE(at + 8) === 0 ? packed : inflateRawSync(packed, { maxOutputLength: room });
        room -= part.length;
        found.set(name, part.toString('utf8'));
      }
      at = start + size;
    }
    return found;
  }
  let at = buf.readUInt32LE(end + 16), room = 60 * 1024 * 1024;
  for (let count = buf.readUInt16LE(end + 10); count > 0 && at + 46 <= end && buf.readUInt32LE(at) === 0x02014b50; count -= 1) {
    const nameEnd = at + 46 + buf.readUInt16LE(at + 28), name = buf.toString('utf8', at + 46, nameEnd);
    const local = buf.readUInt32LE(at + 42), size = buf.readUInt32LE(at + 20), method = buf.readUInt16LE(at + 10);
    if (wanted.test(name) && local + 30 <= buf.length) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const packed = buf.subarray(start, start + size);
      const part = method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: room });
      room -= part.length;
      found.set(name, part.toString('utf8'));
      if (room <= 0) break;
    }
    at = nameEnd + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return found;
}

async function extractDocxText(buf: Buffer): Promise<string> {
  try {
    const parts = await zipParts(buf, /^word\/(?:document|footnotes|endnotes|comments)\.xml$/), packed = parts.get('word/document.xml');
    if (packed) return wordText(packed, { footnotes: parts.get('word/footnotes.xml'), endnotes: parts.get('word/endnotes.xml'), comments: parts.get('word/comments.xml') });
    const plain = buf.toString('utf8');
    return plain.includes('<w:t') ? wordText(plain) : '';
  } catch (err) {
    console.warn('[attachments] docx zip extract failed:', (err as Error).message);
    return '';
  }
}

/** A book, an OpenDocument file or RTF. '' when the file is none of these. */
async function otherText(name: string, mime: string, buf: Buffer): Promise<string> {
  if (/\.epub$/i.test(name) || /epub/i.test(mime)) return epubText(await zipParts(buf, EPUB_PART));
  if (/\.od[tps]$/i.test(name) || /opendocument/i.test(mime)) return odfText((await zipParts(buf, /^content\.xml$/)).get('content.xml') ?? '');
  return buf.toString('latin1', 0, 5) === '{\\rtf' ? rtfText(buf.toString('latin1')) : '';
}
const OTHER = /\.(?:epub|od[tps]|rtf)$/i, OTHER_MIME = /epub|opendocument|\/rtf\b/i;

/** Every slide in order, with the speaker's notes that belong to it. */
async function extractSlides(buf: Buffer): Promise<string> {
  const parts = await zipParts(buf, /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$|^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/);
  const slides = [...parts.keys()].flatMap((name) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1] ?? []).map(Number).sort((x, y) => x - y);
  return slides.map((number, index) => {
    const notes = /notesSlides\/(notesSlide\d+\.xml)/.exec(parts.get(`ppt/slides/_rels/slide${number}.xml.rels`) ?? '')?.[1];
    const spoken = notes ? officeWords(parts.get(`ppt/notesSlides/${notes}`) ?? '').replace(/\n?\d+$/, '').trim() : '';
    return `[Slide ${index + 1}]\n${officeWords(parts.get(`ppt/slides/slide${number}.xml`)!)}${spoken ? `\n[Notes]\n${spoken}` : ''}`;
  }).join('\n\n');
}

/** The first words of a packed text file, without unpacking the rest of it. */
async function startOfPacked(buf: Buffer, chars: number): Promise<string> {
  const { createGunzip } = await import('zlib');
  const parts: Buffer[] = [];
  let size = 0;
  const unpacked = createGunzip();
  unpacked.end(buf);
  for await (const part of unpacked) { parts.push(part as Buffer); size += (part as Buffer).length; if (size >= chars * 4) break; }
  return Buffer.concat(parts).toString('utf8').slice(0, chars);
}

export async function prepareAttachments(
  raw: unknown,
  opts?: { maxImages?: number; maxDocs?: number; maxDocChars?: number; keepData?: boolean; /** What was asked, so a document too long to send whole gives the passages that matter. */ question?: string },
): Promise<PreparedAttachments> {
  const maxImages = opts?.maxImages ?? 25;
  const maxDocs = opts?.maxDocs ?? 25;
  // The model reads about a million tokens; this leaves room for the question, history and answer.
  const maxDocChars = opts?.maxDocChars ?? 3_000_000;
  // With a question, a file is read whole (up to the answer's own limit) so the parts about it can be chosen, not just the start.
  const readCap = opts?.question ? Math.max(maxDocChars, 3_000_000) : maxDocChars;

  const list = Array.isArray(raw) ? raw : [];
  const images: PreparedAttachments['images'] = [];
  const documents: PreparedAttachments['documents'] = [];
  const dataFiles: Array<DataFile & { at: number }> = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const att = item as ChatAttachment;
    if (typeof att.url !== 'string' || !att.url.trim()) continue;
    const name = typeof att.name === 'string' ? att.name : 'attachment';
    const mime = guessMime({ ...att, name });

    if (isImageMime(mime) && images.length < maxImages) {
      images.push({ url: att.url, mimeType: mime, name });
      continue;
    }

    if (documents.length >= maxDocs) continue;

    try {
      const kind = dataKind(name, mime);
      if (kind) {
        const buf = await fetchAsBuffer(att.url);
        // A private sheet answers with a sign-in page, which is not data.
        if (att.linked && kind !== 'xlsx' && /^\s*<(?:!doctype|html|\?xml|head)\b/i.test(buf.toString('utf8', 0, 300))) throw new Error('it is not shared publicly, or it is a page and not a data file');
        const gzip = buf[0] === 0x1f && buf[1] === 0x8b;
        dataFiles.push({ name, kind, gzip, bytes: buf, at: documents.length });
        // Replaced by the table's description below; kept as it is when the file turns out to hold no table.
        const text = kind === 'xlsx' || gzip ? '' : buf.toString('utf8');
        documents.push({ name, mimeType: mime, text: text.slice(0, maxDocChars), chars: text.length });
      } else if (mime.includes('presentationml') || /\.pptx$/i.test(name)) {
        const text = await extractSlides(await fetchAsBuffer(att.url));
        if (!text) throw new Error('no slides with text were found in it');
        documents.push({ name, mimeType: mime, text: text.slice(0, maxDocChars), chars: text.length });
      } else if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
        const buf = await fetchAsBuffer(att.url);
        const text = await extractPdfText(buf);
        documents.push({
          name,
          mimeType: 'application/pdf',
          text,
          chars: text.length,
        });
      } else if (
        mime.includes('wordprocessingml') ||
        /\.docx$/i.test(name)
      ) {
        const buf = await fetchAsBuffer(att.url);
        let text = await extractDocxText(buf);
        if (!text.trim()) {
          text = '[DOCX received — could not extract text. Ask user to paste text or upload PDF/TXT.]';
        }
        documents.push({
          name,
          mimeType: mime,
          text,
          chars: text.length,
        });
      } else if (OTHER.test(name) || OTHER_MIME.test(mime)) {
        const text = await otherText(name, mime, await fetchAsBuffer(att.url));
        if (!text) throw new Error('no words were found in it');
        documents.push({ name, mimeType: mime, text, chars: text.length });
      } else if (isTextishMime(mime, name)) {
        const buf = await fetchAsBuffer(att.url);
        const text = buf.toString('utf8');
        documents.push({
          name,
          mimeType: mime,
          text,
          chars: text.length,
        });
      } else if (!isImageMime(mime)) {
        documents.push({ name, mimeType: mime, chars: 0, text: `[${name} is a kind of file that cannot be read here. Say so plainly, do not guess what it holds, and ask for it as PDF, Word, PowerPoint, Excel (.xlsx), OpenDocument, EPUB, RTF, CSV or text.]` });
      }
    } catch (err) {
      console.warn('[attachments] extract failed:', name, (err as Error).message);
      if (att.linked === 'file') continue;
      if (att.linked === 'sheet') {
        documents.push({ name, mimeType: mime, chars: 0, text: '[The linked Google Sheet could not be opened. Say so plainly and do not guess what it holds. Ask the person to set its sharing to "Anyone with the link", or to download it as Excel or CSV and attach it.]' });
        continue;
      }
      documents.push({
        name,
        mimeType: mime,
        text: `[Could not read attachment: ${(err as Error).message}]`,
        chars: 0,
      });
    }
  }

  const data = dataFiles.length ? await openData(dataFiles.map(({ at: _at, ...file }) => file)) : undefined;
  for (const file of dataFiles) {
    const tables = data?.tables.filter((table) => table.file === file.name) ?? [];
    const document = documents[file.at]!;
    if (tables.length) {
      const about = tables.map(describeTable).join('\n\n');
      const room = opts?.keepData ? WHOLE_DATA_CHARS : Math.max(2_000, Math.floor(maxDocChars / documents.length) - about.length - 400);
      const share = Math.floor(room / tables.length);
      document.text = [about, ...tables.map((table) => (opts?.keepData && table.csv.length > share ? '' : `Rows of ${table.name}:\n${tableRows(table, share)}`))].filter(Boolean).join('\n\n').slice(0, maxDocChars);
      document.chars = document.text.length;
    } else if (!document.text) {
      const reason = data?.unread.find((item) => item.name === file.name)?.reason;
      const start = file.gzip && file.kind !== 'xlsx' ? await startOfPacked(Buffer.from(file.bytes), Math.min(maxDocChars, 400_000)).catch(() => '') : '';
      if (start) {
        document.text = `[${file.name} is too large to calculate from, so only its start is shown. Never give a total, count, average or ranking for the whole file; say what the limit is and suggest splitting it.]\n${start}`;
        document.chars = document.text.length;
        continue;
      }
      document.text = `[${file.name} could not be read as a table${reason ? `: ${reason}` : ': it holds no rows'}. Say so plainly and do not guess what it holds.]`;
      document.chars = 0;
    }
  }
  if (data && (!opts?.keepData || !data.tables.length)) data.close();

  // When the documents are longer than the answer can read, each gives its share of what bears on the question.
  const heads = documents.reduce((sum, d) => sum + d.name.length + d.mimeType.length + 60, 0);
  const evidence = documentEvidence(documents, opts?.question ?? '', Math.max(1, maxDocChars - heads));
  const documentBlock = documents
    .map(
      (d, index) =>
        `--- FILE: ${d.name} (${d.mimeType}, ${d.chars} chars) ---\n${evidence[index] || '(empty / scanned PDF with no extractable text)'}`,
    )
    .join('\n\n')
    .slice(0, maxDocChars);

  return {
    images,
    documents,
    documentBlock,
    hasImages: images.length > 0,
    hasDocuments: documents.length > 0,
    ...(data?.tables.length && opts?.keepData ? { data } : {}),
  };
}

/** A reader's own documents read together with a public search take the ordinary answer route, with the files as evidence. */
export function searchesWithDocuments(prepared: PreparedAttachments, requiredCapabilities: readonly string[] | undefined, download: unknown): boolean {
  return prepared.hasDocuments && !prepared.hasImages && !download
    && Boolean(requiredCapabilities?.includes('research.public-web'));
}

const REMEMBERED_FILE_CHARS = 200_000;

/** The words read from the reader's own files, returned to that reader so a follow-up question can include them.
 * Keys are hidden and nothing is stored on the server. */
export function readFileTexts(prepared: PreparedAttachments, links: ReadonlyArray<{ url: string; name: string }> = []): Array<{ name: string; text: string; url?: string }> {
  return prepared.documents.filter(d => d.chars > 0 && d.text.trim() && !d.text.startsWith('[DOCX received'))
    .map(d => ({ name: d.name.slice(0, 120), text: withoutCredentialLines(d.text.slice(0, REMEMBERED_FILE_CHARS)),
      // With its address, a later question can have the rows read again.
      ...(links.find(link => link.name === d.name) ? { url: links.find(link => link.name === d.name)!.url } : {}) }));
}

/** Pick vision / doc model per product rules. */
export function pickAttachmentModel(
  prompt: string,
  prepared: PreparedAttachments,
): { modelId: ModelId; reason: string; kind: 'vision' | 'document' | 'mixed' } {
  if (prepared.hasImages && !prepared.hasDocuments) {
    return {
      modelId: 'deepseek_v4_1_flash_1017',
      reason: 'Image analysis → configured default model, subject to verified modality support',
      kind: 'vision',
    };
  }

  if (prepared.hasDocuments && !prepared.hasImages) {
    const chars = prepared.documents.reduce((n, d) => n + d.chars, 0);
    if (chars > 60_000 || /\b(long|entire|full)\b.*\b(doc|document|pdf|report)\b/i.test(prompt)) {
      return {
        modelId: 'deepseek_v4_1_flash_1017',
        reason: 'Long document → configured default model',
        kind: 'document',
      };
    }
    if (
      chars < 8_000 &&
      !/\b(analyze|analyse|review|critique|summarize in depth|deep)\b/i.test(prompt)
    ) {
      return {
        modelId: 'deepseek_v4_1_flash_1017',
        reason: 'Short doc → DeepSeek Flash',
        kind: 'document',
      };
    }
    return {
      modelId: 'deepseek_v4_1_flash_1017',
      reason: 'Document analysis → configured default model',
      kind: 'document',
    };
  }

  // The verified default route handles images and extracted document text.
  return {
    modelId: 'deepseek_v4_1_flash_1017',
    reason: 'Mixed image + documents → configured default model, subject to verified modality support',
    kind: 'mixed',
  };
}

export function defaultAttachmentPrompt(prepared: PreparedAttachments, prompt: string): string {
  if (prompt.trim()) return prompt.trim();
  if (prepared.hasImages && prepared.hasDocuments) {
    return 'Analyze the attached image(s) and document(s). Summarize what you see, extract key text, and call out issues or next steps.';
  }
  if (prepared.hasImages) {
    return 'Analyze this screenshot/image. Describe what you see, extract any error or UI text, and suggest concrete fixes or design improvements.';
  }
  return 'Analyze the attached document(s). Summarize key points, structure, and actionable takeaways.';
}
