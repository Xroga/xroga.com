/**
 * The words and rows of the files a person attached, as evidence for a connected-app request ("email the figures in this
 * sheet to Maria"). It is the same untrusted, bounded reference evidence a multi-step app workflow already uses: it can
 * fill in what the person asked for and never decides what is done, and every change that uses it waits for review.
 */
import { prepareAttachments } from '../../ai/attachments.js';
import { withoutCredentialLines } from '../../ai/safeContext.js';

export const ATTACHED_FILE = 'attached_file';
/** What one piece of evidence and one request may hold, as in the app selectors. */
const PIECE = 8_000;
const PIECES = 3;
/** Xroga's own lists of what can be worked on in the page. They are not the person's files. */
const OWN_LIST = /^xroga-[a-z]+-index\.txt$/;

export interface AttachedEvidence {
  pieces: Array<{ sourceRequest: string; toolkit: string; toolSlug: string; data: string }>;
  /** Said with the review: what was used, and that a file itself does not travel. */
  note: string;
}

export class AttachedFileUnreadable extends Error {}

const listed = (names: readonly string[]) => names.map((name) => `"${name.replace(/[\r\n[\]()`*_"<>]+/g, ' ').trim().slice(0, 80)}"`).join(', ');

export async function attachedFileEvidence(attachments: unknown, question: string, pieces = PIECES): Promise<AttachedEvidence | null> {
  const own = (Array.isArray(attachments) ? attachments : []).filter((item) => !OWN_LIST.test(String((item as { name?: unknown } | null)?.name ?? '')));
  if (!own.length) return null;
  const most = PIECE * pieces;
  const prepared = await prepareAttachments(own, { maxDocChars: most, question });
  const read = prepared.documents.filter((document) => document.chars > 0 && document.text.trim());
  if (prepared.documents.length && !read.length) {
    throw new AttachedFileUnreadable(`Xroga could not read ${listed(prepared.documents.map((document) => document.name))}, so nothing was done in your apps. Attach it as PDF with selectable text, Word, Excel, CSV or text, or write the details in your message.`);
  }
  const pictures = prepared.images.map((image) => image.name ?? 'picture');
  const note = [
    read.length ? `Taken from ${listed(read.map((document) => document.name))}: only its words and figures are used, the file itself is not sent along.` : '',
    pictures.length ? `${listed(pictures)} ${pictures.length === 1 ? 'is a picture and was' : 'are pictures and were'} not used.` : '',
  ].filter(Boolean).join(' ');
  if (!read.length) return { pieces: [], note };
  const text = withoutCredentialLines(prepared.documentBlock).slice(0, most);
  const count = Math.ceil(text.length / PIECE);
  return {
    note,
    pieces: Array.from({ length: count }, (_, at) => ({
      sourceRequest: `Contents of the files the person attached to this request${count > 1 ? `, part ${at + 1} of ${count}` : ''}: ${listed(read.map((document) => document.name))}`.slice(0, 500),
      toolkit: ATTACHED_FILE,
      toolSlug: 'READ_ATTACHED_FILE',
      data: text.slice(at * PIECE, (at + 1) * PIECE),
    })),
  };
}
