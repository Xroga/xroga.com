/**
 * Chat attachments — images (Grok vision) and docs (extract text → LLM).
 */

import { createRequire } from 'module';
import type { ModelId } from './models.js';
import { boundedPublicGet, publicHttpsUrl } from '../security/egress/urlPolicy.js';
import { withoutCredentialLines } from './safeContext.js';
import { focusDocument } from './documentFocus.js';
import { tableFigures } from '../services/integrations/resultData.js';
import { docxText, odfText, pptxText, xlsxText } from './officeText.js';

// Import implementation directly — package root runs demo code on load in ESM
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  data: Buffer,
) => Promise<{ text?: string }>;

export interface ChatAttachment {
  url: string;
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
}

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
  if (/\.(txt|md|csv|json|ts|tsx|js|jsx|css|html|log|yml|yaml)$/i.test(name)) return true;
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

async function extractPdfText(buf: Buffer): Promise<string> {
  try {
    // The bundled reader misreads a Node Buffer and reports a broken file. A plain byte array reads correctly.
    const parsed = await pdfParse(new Uint8Array(buf) as unknown as Buffer);
    return (parsed.text || '').trim();
  } catch (err) {
    console.warn('[attachments] pdf-parse failed:', (err as Error).message);
    return '';
  }
}

function extractWtText(xml: string): string {
  const parts = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** Minimal ZIP reader for DOCX (local file headers + deflate/store). */
async function extractDocxText(buf: Buffer): Promise<string> {
  try {
    const asUtf8 = buf.toString('utf8');
    if (asUtf8.includes('<w:t')) {
      const direct = extractWtText(asUtf8);
      if (direct) return direct;
    }
  } catch {
    /* continue */
  }

  try {
    const { inflateRawSync } = await import('zlib');
    const target = 'word/document.xml';
    let offset = 0;
    while (offset + 30 < buf.length) {
      if (buf.readUInt32LE(offset) !== 0x04034b50) break;
      const method = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
      const dataStart = offset + 30 + nameLen + extraLen;
      const data = buf.subarray(dataStart, dataStart + compSize);
      offset = dataStart + compSize;
      if (name !== target) continue;
      let xml: Buffer;
      if (method === 0) xml = Buffer.from(data);
      else if (method === 8) xml = inflateRawSync(data);
      else continue;
      return extractWtText(xml.toString('utf8'));
    }
  } catch (err) {
    console.warn('[attachments] docx zip extract failed:', (err as Error).message);
  }
  return '';
}

export async function prepareAttachments(
  raw: unknown,
  opts?: { maxImages?: number; maxDocs?: number; maxDocChars?: number; /** What the reader asked: when files must be cut, the parts about it are kept. */ question?: string },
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
      if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
        const buf = await fetchAsBuffer(att.url);
        const text = await extractPdfText(buf);
        documents.push({
          name,
          mimeType: 'application/pdf',
          text: text.slice(0, readCap),
          chars: text.length,
        });
      } else if (
        mime.includes('wordprocessingml') ||
        /\.docx$/i.test(name)
      ) {
        const buf = await fetchAsBuffer(att.url);
        let text = docxText(buf) || await extractDocxText(buf);
        if (!text.trim()) {
          text = '[DOCX received — could not extract text. Ask user to paste text or upload PDF/TXT.]';
        }
        documents.push({
          name,
          mimeType: mime,
          text: text.slice(0, readCap),
          chars: text.length,
        });
      } else if (/presentationml|\.pptx$/i.test(mime + name) || /\.pptx$/i.test(name)) {
        const text = pptxText(await fetchAsBuffer(att.url));
        documents.push({ name, mimeType: mime, text: (text || '[PowerPoint received, but no text was found on its slides.]').slice(0, readCap), chars: text.length });
      } else if (/spreadsheetml|\.xlsx$/i.test(mime + name)) {
        const text = await xlsxText(await fetchAsBuffer(att.url));
        documents.push({ name, mimeType: mime, text: (text || '[Excel file received, but no cells with values were found.]').slice(0, readCap), chars: text.length });
      } else if (/opendocument|\.(odt|ods|odp)$/i.test(mime + name)) {
        const text = odfText(await fetchAsBuffer(att.url));
        documents.push({ name, mimeType: mime, text: (text || '[OpenDocument file received, but no text was found in it.]').slice(0, readCap), chars: text.length });
      } else if (isTextishMime(mime, name)) {
        const buf = await fetchAsBuffer(att.url);
        const text = buf.toString('utf8');
        documents.push({
          name,
          mimeType: mime,
          text: text.slice(0, readCap),
          chars: text.length,
        });
      } else {
        // A type nobody reads here is said out loud, so the answer tells the reader instead of ignoring the file.
        const note = `[Could not read ${name}: files of type ${mime} are not read yet. Ask the reader for a PDF, Word, Excel, PowerPoint, text or image copy.]`;
        documents.push({ name, mimeType: mime, text: note, chars: 0 });
      }
    } catch (err) {
      console.warn('[attachments] extract failed:', name, (err as Error).message);
      documents.push({
        name,
        mimeType: mime,
        text: `[Could not read attachment: ${(err as Error).message}]`,
        chars: 0,
      });
    }
  }

  // Totals and counts are worked out here over every row, before anything is cut, so they are never the model's own adding up.
  const sums = documents.map((d) => {
    if (!d.chars || !/csv|tab-separated|spreadsheet|excel/i.test(d.mimeType) && !/\.(csv|tsv|xlsx|ods)$/i.test(d.name)) return '';
    const sheets = /^Sheet "/.test(d.text) ? d.text.split(/\n\n(?=Sheet ")/) : [d.text];
    const told = sheets.flatMap((sheet) => {
      const [, title, rows] = /^(Sheet ".*?") \(\d+ rows, \d+ columns\):\n([\s\S]*)$/.exec(sheet) ?? [, '', sheet];
      const text = tableFigures(rows!);
      return text ? [`${title ? `${title}: ` : ''}${text}`] : [];
    }).join('\n');
    return told ? `Exact figures, worked out by Xroga over every row:\n${told}\n\n` : '';
  });

  // When the documents are longer than the answer can read, every one keeps an equal share.
  const allFit = documents.reduce((sum, d) => sum + d.text.length, 0) <= maxDocChars;
  const share = allFit ? maxDocChars : Math.max(1, Math.floor(maxDocChars / documents.length) - 200);
  if (opts?.question && !allFit) for (const d of documents) if (d.text.length > share) d.text = focusDocument(d.text, opts.question, share);
  const documentBlock = documents
    .map(
      (d, index) =>
        `--- FILE: ${d.name} (${d.mimeType}, ${d.chars} chars) ---\n${sums[index]}${d.text.slice(0, share) || '(empty / scanned PDF with no extractable text)'}`,
    )
    .join('\n\n')
    .slice(0, maxDocChars);

  return {
    images,
    documents,
    documentBlock,
    hasImages: images.length > 0,
    hasDocuments: documents.length > 0,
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
export function readFileTexts(prepared: PreparedAttachments): Array<{ name: string; text: string }> {
  return prepared.documents.filter(d => d.chars > 0 && d.text.trim() && !d.text.startsWith('[DOCX received'))
    .map(d => ({ name: d.name.slice(0, 120), text: withoutCredentialLines(d.text.slice(0, REMEMBERED_FILE_CHARS)) }));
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
