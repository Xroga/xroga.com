/** How an answer about PDFs gets its files: made here, checked, and the assistant is asked again only when one could not be made. */
import { showCards, cardsFor } from '@/lib/video/cards';
import { keepMade, type MadeCard } from '@/lib/video/made';
import { keepPicture, keptPicture } from '@/lib/video/pictures';
import { isPaper, keepPaper, keptPaper, PAPER_INDEX_NAME, wantsPaperWork, wantsPdf } from './kept';
import { readPaperRequests } from './requests';

type Attachment = { url: string; mimeType?: string; name?: string };
const listAttachment = (text: string): Attachment => ({ url: `data:text/plain;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}`, mimeType: 'text/plain', name: PAPER_INDEX_NAME });
/** A second try mends a wrong field or page; a third seldom does. */
const ROUNDS = 2;

/** The same attachments with what happened so far, for asking once more. */
export const withPaperNote = <One extends { name?: string }>(attachments: readonly One[], note: string): Array<One | Attachment> => [...attachments, listAttachment(note)];

/** Remembers the PDFs of a message, and adds the list they are worked on from when the message wants that. */
export async function paperAttachments(files: readonly File[], sent: readonly Attachment[], earlier: readonly string[], earlierPictures: readonly string[], message: string): Promise<Attachment[]> {
  const stem = (name = '') => name.replace(/( \(text\))?\.\w+$/, ''), mine = files.filter(isPaper), ids = mine.map(keepPaper);
  mine.forEach((file, i) => {
    // The person sees their file once, under its own name, however many pieces of it travel.
    const pieces = sent.filter((one) => !cardsFor(one) && (one.name === file.name || stem(one.name).startsWith(stem(file.name))));
    pieces.forEach((piece, at) => showCards(piece, at ? [] : [{ name: file.name, type: 'application/pdf', paperId: ids[i]! }]));
  });
  // A PDF sent now always comes with the tools, and the model decides from the words whether they are needed.
  if (!mine.length && !wantsPaperWork(message)) return [];
  const pictures = files.filter((file) => file.type.startsWith('image/')), known = [...new Set([...earlier.slice(-8), ...ids])].filter((id) => keptPaper(id));
  if (!known.length && !(pictures.length && wantsPdf(message))) return [];
  return listOf(known, earlierPictures, pictures);
}

/** The list for PDFs of earlier messages, when the answer itself asked for it. */
export const keptPaperAttachments = (earlier: readonly string[], earlierPictures: readonly string[]): Promise<Attachment[]> => listOf(earlier.slice(-8), earlierPictures, []);

async function listOf(known: readonly string[], earlierPictures: readonly string[], pictures: readonly File[]): Promise<Attachment[]> {
  const { paperIndex } = await import('./make'), shown = [...new Set([...earlierPictures.slice(-6), ...pictures.map(keepPicture)])].flatMap((id) => { const file = keptPicture(id); return file ? [{ id, name: file.name }] : []; });
  const list = listAttachment(await paperIndex(known.map((id) => ({ id, file: keptPaper(id)! })), shown));
  showCards(list, []);
  return [list];
}

export async function finishPapers<Answer extends { response?: string; madeFiles?: MadeCard[] }>(first: Answer, deps: { ask: (note: string) => Promise<Answer>; onProgress?: (text: string) => void; signal?: AbortSignal }): Promise<Answer> {
  let answer = first;
  const files: MadeCard[] = [...first.madeFiles ?? []];
  for (let round = 1; ; round++) {
    const { requests, refused, text } = readPaperRequests(answer.response ?? '');
    const done = (response: string) => ({ ...answer, response, ...(files.length ? { madeFiles: files } : {}) });
    if (!requests.length && !refused.length) return done(text || (answer.response ?? ''));
    const { makePapers } = await import('./make');
    const made = await makePapers(requests, (id) => keptPaper(id) ?? keptPicture(id), (file, notes) => ({ ...keepMade({ file, notes }), ...(isPaper(file) ? { paperId: keepPaper(file) } : {}), ...(/^image\//.test(file.type) ? { pictureId: keepPicture(file) } : {}) }), deps.onProgress, deps.signal);
    files.push(...made.files);
    const failed = [...refused, ...made.failed].map((reason) => `Not made: ${reason}`);
    if (!failed.length) return done(text || 'Here is your file.');
    if (round >= ROUNDS || deps.signal?.aborted) return done([text, ...failed].filter(Boolean).join('\n\n'));
    answer = await deps.ask([...failed, files.length ? `Already made and shown to the person: ${files.map((file) => file.name).join(', ')}. Do not make these again.` : '', 'If the reason can be corrected, send the block again with only the corrected files. Otherwise answer without a block: tell the person plainly what could not be made and why, or do it in the answer itself. Never say a file exists that is not listed as made.'].filter(Boolean).join('\n'));
  }
}
