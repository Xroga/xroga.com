/** How the Workspace chat uses video inspection. */
import { getAccessToken } from '@/lib/api';
import type { ChatAttachment } from '@/lib/api';
import { transcribeVoiceAudio } from '@/lib/voiceApi';
import { isAudioFile, readyToSend } from '@/lib/chatUploads';
import { evenLines, type Cue } from './cues';
import type { EditRequest } from './edits';
import { indexVideo, inspect, overviewSheets, sharedSheets } from './engine';
import { describeVideo, mentionsVideo, sheetPlan, speechAnswer, VIDEO_INDEX_NAME } from './evidence';
import { videoLimits } from './limits';
import { keepPicture, keptPicture, pictureIndex, PICTURE_INDEX_NAME, wantsCodeRead, wantsPictureEdit } from './pictures';
import type { MakeRequest, VideoRequest } from './requests';
import { designProject } from '@/lib/design/projects';
import { createVideoSession, type VideoEntry } from './session';
import { allCollections, COLLECTION_NOTE, collectionLine } from './collections';
import { cardOfCamera, keepMade, type MadeCard } from './made';
import type { MadeFile } from './render';
import { quietSpans } from './sound';
import { timeLeft } from './store';
import { indexSound, monoAudio, SPEECH_RATE, transcribeSamples } from './speech';
import type { SpokenLine } from '@/lib/local/ai';

export const videoSession = createVideoSession((file, options) => isAudioFile(file) ? indexSound(file) : indexVideo(file, options));

import { cardsFor, showCards, type AttachmentCard } from './cards';

function textAttachment(name: string, text: string): ChatAttachment {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let at = 0; at < bytes.length; at += 32_768) binary += String.fromCharCode(...bytes.subarray(at, at + 32_768));
  return { url: `data:text/plain;base64,${btoa(binary)}`, mimeType: 'text/plain', name };
}

/** Waits for the videos to finish being read; a failed one is reported, not waited for. */
export function settled(ids: readonly string[], signal?: AbortSignal): Promise<VideoEntry[]> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const found = ids.flatMap(id => videoSession.find(id) ?? []);
      if (signal?.aborted) { stop(); reject(new DOMException('Stopped.', 'AbortError')); }
      else if (found.every(entry => entry.status !== 'queued' && entry.status !== 'reading')) { stop(); resolve(found); }
    };
    const unsubscribe = videoSession.subscribe(check);
    const stop = () => { unsubscribe(); signal?.removeEventListener('abort', check); };
    signal?.addEventListener('abort', check);
    check();
  });
}

/** The spoken words of one file; a note says why when they could not be read. */
export async function hear(file: File, signal?: AbortSignal): Promise<NonNullable<VideoEntry['speech']>> {
  try {
    const token = await getAccessToken();
    if (!token) throw new Error('Sign in to read speech.');
    return await transcribeSamples(await monoAudio(file),
      async wav => {
        let lines: Cue[] | undefined;
        const text = await transcribeVoiceAudio(wav, signal, { freeOnly: true, preparedPcm: true, expectedToken: token, onLines: found => { lines = found; } });
        return { text, lines };
      }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    // Without the speech service, a small model on this device listens instead.
    const heard = await import('./hearing').then(({ hearLocally }) => hearLocally(file, signal)).catch((failure: unknown) => { if (signal?.aborted) throw failure; return undefined; });
    if (heard?.length) return { segments: heard };
    return { segments: [], note: error instanceof Error ? error.message : 'Speech could not be read.' };
  }
}

async function listen(entry: VideoEntry, signal?: AbortSignal) {
  // What failed or stopped part way is tried again when it is asked for again.
  if (!entry.speech || entry.speech.note) videoSession.keepSpeech(entry.id, await hear(entry.file, signal));
}

const asksForSpeech = (message: string) => /\b(?:say|says|said|saying|speak|speech|spoken|voice|narrat\w*|transcri\w*|audio|talk\w*|quote)\b|बोल|आवाज़|آواز/iu.test(message);

/** The video index and overview pictures for one message, ahead of the user's other files. */
export async function videoAttachments(entries: readonly VideoEntry[], otherFiles: number, message: string, signal?: AbortSignal): Promise<ChatAttachment[]> {
  if (!entries.length) return [];
  let videos = await settled(entries.map(entry => entry.id), signal);
  // Words are all a sound recording has to show.
  const hear = videos.length <= 3 && asksForSpeech(message) ? videos : videos.filter(entry => isAudioFile(entry.file)).slice(0, 8);
  if (hear.length) {
    await Promise.all(hear.map(entry => listen(entry, signal)));
    videos = await settled(entries.map(entry => entry.id), signal);
  }
  const readable = videos.filter((entry): entry is VideoEntry & { index: NonNullable<VideoEntry['index']> } => Boolean(entry.index?.width));
  const plan = sheetPlan(readable.length, videoLimits.videos - 1 - otherFiles);
  const pictures = plan.shared
    ? await sharedSheets(readable, plan.shared)
    : (await Promise.all(readable.map((entry, i) => overviewSheets(entry.id, entry.index, plan.perVideo[i]!)))).flat();
  const manifest = [`Videos attached in this conversation: ${videos.length}.`, ...videos.map(describeVideo),
    'Attached pictures are contact sheets labelled with the video and time; read each left to right, top to bottom.'].join('\n\n');
  const attachments = [textAttachment(VIDEO_INDEX_NAME, manifest), ...await readyToSend(pictures)];
  // The message lists the videos the user added, not the evidence made from them.
  const videoCards: AttachmentCard[] = videos.map(entry => ({ name: entry.file.name, type: entry.file.type || 'video/mp4', videoId: entry.id, thumbnail: entry.index?.thumbnail, seconds: entry.index?.duration }));
  attachments.forEach((attachment, i) => showCards(attachment, i ? [] : videoCards));
  return attachments;
}

/** For a follow-up that is about an earlier video: its evidence again, without listing it as a new file. */
export async function followUpVideoAttachments(videoIds: readonly string[], message: string, signal?: AbortSignal, meant = false): Promise<ChatAttachment[]> {
  const entries = videoIds.flatMap(id => videoSession.find(id) ?? []);
  if (!videoIds.length || !(meant || mentionsVideo(message))) return [];
  if (!entries.length) {
    // The page was reloaded, so the videos are gone from this computer's memory: say so rather than answer from recollection.
    const note = textAttachment('video note.txt', 'The videos attached earlier are no longer open on this page and cannot be watched again. If this question needs anything not already said in the conversation, ask the user to attach the video again. Do not guess what it shows.');
    showCards(note, []);
    return [note];
  }
  // A file made here is looked at now, when it is first asked about.
  for (const entry of entries) if (entry.made && entry.status === 'stopped') videoSession.retry(entry.id);
  const attachments = await videoAttachments(entries, 0, message, signal);
  // A follow-up adds no files; its message only notes which videos it is about.
  attachments.forEach((attachment, i) => showCards(attachment, i ? [] : (cardsFor(attachment) ?? []).map(card => ({ ...card, repeated: true }))));
  return attachments;
}

/** The newest pictures first, then earlier ones, within what one message can carry. */
export function combinedEvidence(note: string, newest: ChatAttachment[], original: ChatAttachment[]): ChatAttachment[] {
  const chosen: ChatAttachment[] = [textAttachment(VIDEO_INDEX_NAME, note)];
  let size = chosen[0]!.url.length;
  for (const attachment of [...newest, ...original]) {
    if (chosen.length >= videoLimits.videos || size + attachment.url.length > 9_200_000) continue;
    chosen.push(attachment);
    size += attachment.url.length;
  }
  return chosen;
}

/** Whose clips were brought into this tab, for the credit that goes with a finished film. */
const credits = new Map<string, string>(), brought = new Set<string>();

/** Carries out the closer looks an answer asked for. One that fails is reported; the others continue. */
export async function lookCloser(requests: readonly VideoRequest[], signal?: AbortSignal, onProgress?: (text: string) => void): Promise<{ attachments: ChatAttachment[]; notes: string[]; files: MadeCard[] }> {
  const notes: string[] = [], pictures: File[] = [], heard: string[] = [], files: MadeCard[] = [];
  for (const request of requests) {
    try {
      if (request.tool === 'see') {
        const file = videoSession.find(request.video)?.file ?? keptPicture(request.video);
        if (!file) throw new Error(`${request.video} is not available in this conversation.`);
        const { seen } = await import('./seeing'), result = await seen(request, file, signal);
        notes.push(...result.notes); pictures.push(...result.pictures);
        for (const picture of result.pictures) files.push(keepMade({ file: picture, notes: [] }, undefined, keepPicture(picture)));
      } else if (request.tool === 'footage') {
        const { fetchFootage } = await import('./footage'), arriving: Array<Promise<VideoEntry>> = [];
        // Each clip is looked through while the next ones still arrive.
        const { missed } = await fetchFootage(request.find, brought, signal, undefined, request.tall, one => {
          arriving.push(videoSession.add([one.file], request.find.length > 3).then(([entry]) => {
            credits.set(entry!.id, one.clip.credit);
            notes.push(`${entry!.id} is real footage found for "${one.words}": ${one.clip.credit}.`);
            return entry!;
          }));
        });
        const entries = await Promise.all(arriving);
        if (missed.length) notes.push(`No open footage was found for: ${missed.join(', ')}. Try other or simpler words, in English.`);
        for (const entry of await settled(entries.map(one => one.id), signal)) {
          if (!entry.index) { notes.push(`${entry.id} could not be opened: ${entry.error ?? 'unknown reason'}. Do not use it.`); continue; }
          notes.push(describeVideo(entry));
          pictures.push(...await overviewSheets(entry.id, entry.index, 1));
        }
      } else if (request.tool === 'find') {
        const { found } = await import('./finding'), result = await found(request, { fileOf: id => videoSession.find(id)?.file, keep: keepPicture, ...(signal ? { signal } : {}), ...(onProgress ? { onProgress } : {}) });
        notes.push(...result.notes); pictures.push(...result.pictures);
        for (const file of [...result.pictures, ...result.files]) files.push(keepMade({ file, notes: [] }, undefined, file.type.startsWith('image/') ? keepPicture(file) : undefined));
      } else if (request.tool === 'watch') {
        const { watchFile } = await import('./render'), { facts, picture, table } = await watchFile(request.video, videoSession.find(request.video)?.file, request, signal);
        const blob = await new Promise<Blob | null>(resolve => { picture.toBlob(resolve, 'image/jpeg', 0.85); });
        if (blob) { const file = new File([blob], `movement in ${request.video}.jpg`, { type: 'image/jpeg' }); pictures.push(file); files.push(keepMade({ file, width: picture.width, height: picture.height, notes: [] }, undefined, keepPicture(file))); }
        files.push(keepMade({ file: new File([table], `movement in ${request.video}.csv`, { type: 'text/csv' }), notes: facts }));
        notes.push(...facts, `A picture of where things moved in ${request.video}, and a table of each one, were made and shown to the person.`);
      } else if (request.tool === 'info') {
        const { fileFacts } = await import('./render');
        notes.push(await fileFacts(request.video, videoSession.find(request.video)?.file, signal));
      } else if (request.tool === 'transcript') {
        const entry = videoSession.find(request.video);
        if (!entry) throw new Error(`${request.video} is not available in this conversation.`);
        await listen(entry, signal);
        let turns: Array<{ start: number; end: number; who: number }> | undefined;
        if (request.speakers) try { turns = await import('./hearing').then(({ speakersIn }) => speakersIn(entry.file, signal)); } catch (error) { if (signal?.aborted) throw error; notes.push(`Who speaks when could not be told apart in ${request.video}: ${error instanceof Error ? error.message : 'unknown reason'}`); }
        heard.push(speechAnswer(videoSession.find(request.video)!, request.query, request.lines, turns));
        if (turns?.length) heard.push('Speakers are told apart by voice only and numbered anew in each recording. Use a name only when somebody says it.');
      } else {
        const result = await inspect(request, id => videoSession.find(id)?.file, signal);
        pictures.push(...result.files);
        notes.push(...result.notes);
      }
    } catch (error) {
      if (signal?.aborted) throw error;
      notes.push(`A closer look failed: ${error instanceof Error ? error.message : 'unknown reason'}`);
    }
  }
  const manifest = ['Results of the closer look.', ...videoSession.entries().map(entry => `${entry.id} "${entry.file.name}"${entry.index ? `, ${entry.index.duration.toFixed(1)} seconds` : ''}`), ...notes, ...heard].join('\n');
  const attachments = [...await readyToSend(pictures.slice(0, videoLimits.videos - 1)), ...(heard.length ? [textAttachment('video speech.txt', manifest)] : [])];
  attachments.forEach(attachment => showCards(attachment, []));
  return { attachments, notes: [...notes, ...heard], files };
}

/** An edit meant for each of its parts, as one edit per part. */
export const apart = (edit: EditRequest): EditRequest[] => !edit.each || edit.parts.length < 2 ? [edit] : edit.parts.slice(0, 60).map((part, i) => ({ ...edit, each: false, parts: [part], name: edit.name.replace(/(\.\w+)$/, ` ${i + 1}$1`) }));


/** Makes the files an answer asked for, one after another. One that fails is reported; the others are still made. `room` is the most bytes a sound or video may take. */
export async function makeFiles(edits: readonly MakeRequest[], onProgress?: (text: string) => void, signal?: AbortSignal, room?: number): Promise<{ files: MadeCard[]; failed: string[] }> {
  const files: MadeCard[] = [], failed: string[] = [], earlier = new Map<string, File>(), spoken = new Map<string, readonly SpokenLine[]>();
  // A later request of the same answer may use a file made just before it, by its name.
  const fileOf = (id: string) => { const name = /^[VP]?@(.+)$/.exec(id)?.[1]; return name ? earlier.get(name.toLowerCase()) : videoSession.find(id)?.file ?? keptPicture(id); };
  const keep = (made: MadeFile, designId?: string) => {
    const { type } = made.file;
    earlier.set(made.file.name.toLowerCase(), made.file);
    files.push(keepMade(made, /^(video|audio)\//.test(type) ? videoSession.keep(made.file) : undefined, type.startsWith('image/') && type !== 'image/gif' && type !== 'image/svg+xml' ? keepPicture(made.file) : undefined, designId));
  };
  const help = (name: string) => {
    let shown = '', begun = performance.now(), last = 0;
    return {
      ...(signal ? { signal } : {}), fileOf, ...(room ? { room } : {}),
      async cuesOf(id: string) {
        // What was read aloud here is known word for word and need not be listened to.
        const known = spoken.get(id.replace(/^V@/, '').toLowerCase());
        if (known) return { cues: evenLines(known.map(line => ({ ...line }))).lines };
        const entry = videoSession.find(id);
        if (!entry) return { cues: [] };
        onProgress?.(`Listening to ${id} for ${name}…`);
        await listen(entry, signal);
        const speech = videoSession.find(id)?.speech, cues = evenLines(speech?.segments ?? []);
        const notes = [speech?.note, cues.estimated ? `The caption times of ${id} are estimated, because the speech service gave none for each line.` : undefined].filter(Boolean);
        return { cues: cues.lines, ...(notes.length ? { note: notes.join(' ') } : {}) };
      },
      quietOf: async (id: string) => { const file = fileOf(id); return file ? quietSpans(await monoAudio(file), SPEECH_RATE) : []; },
      onProgress(part: number, text?: string) {
        // A new kind of work begins its own count.
        if (part < last) begun = performance.now();
        last = part;
        const now = `${text ? `${text} for ${name}` : `Making ${name}`}… ${Math.floor(part * 100)}%${timeLeft(part, (performance.now() - begun) / 1000)}`;
        if (now !== shown) { shown = now; onProgress?.(now); }
      },
    };
  };
  const wanted: MakeRequest[] = [];
  for (const edit of edits) {
    if (edit.tool !== 'edit') { wanted.push(edit); continue; }
    if (!edit.split) { wanted.push(...apart(edit)); continue; }
    try { const { pieces } = await import('./render'); wanted.push(...await pieces(edit, help(edit.name))); } catch (error) { if (signal?.aborted) throw error; failed.push(`${edit.name}: ${error instanceof Error ? error.message : 'it could not be divided'}`); }
  }
  for (const edit of wanted) {
    const name = edit.name || 'the design';
    onProgress?.(`Making ${name}…`);
    try {
      if (edit.tool === 'camera') { files.push(cardOfCamera(edit)); continue; }
      if (edit.tool === 'design') {
        const { makeDesign } = await import('@/lib/design/make'), { designId, ...made } = await makeDesign(edit, { fileOf, signal, onProgress });
        keep(made, designId);
        continue;
      }
      if (edit.tool === 'speak' || edit.tool === 'split') {
        const { spokenFile, splitFiles } = await import('./hearing'), tools = { fileOf, signal, onProgress };
        if (edit.tool === 'split') for (const made of await splitFiles(edit, tools)) keep(made);
        else { const { lines, ...made } = await spokenFile(edit, tools); spoken.set(made.file.name.toLowerCase(), lines); keep(made); }
        continue;
      }
      // The media code is large, so it is loaded only when something is made.
      const { makeFile } = await import('./render');
      const made = await makeFile(edit, help(name));
      const used = [...new Set([...edit.parts.map(part => part.video), ...edit.withs.map(one => one.video)])].flatMap(id => credits.get(id) ?? []);
      if (used.length) made.notes.push(`Real footage used: ${used.join('; ')}.`);
      keep(made);
    } catch (error) {
      if (signal?.aborted) throw error;
      failed.push(`${name}: ${error instanceof Error ? error.message : 'it could not be made.'}`);
    }
  }
  return { files, failed };
}

/** Codes in attached pictures and PDF pages, read on the device before the question is sent, so the answer is exact at once. */
export async function codeAttachments(files: readonly File[], message: string): Promise<ChatAttachment[]> {
  if (!wantsCodeRead(message)) return [];
  const notes: string[] = [];
  for (const file of files.filter(one => one.type.startsWith('image/') || one.type === 'application/pdf').slice(0, 8)) {
    try { const { codesOfFile } = await import('./seeing'); notes.push(...await codesOfFile(file)); } catch { notes.push(`Codes in "${file.name}" could not be read here.`); }
  }
  if (!notes.length) return [];
  const list = textAttachment('xroga-codes.txt', notes.join('\n').slice(0, 40_000));
  showCards(list, []);
  return [list];
}

const designText = (found: ReadonlyArray<NonNullable<Awaited<ReturnType<typeof designProject>>>>) => ['Designs made in this conversation, newest last. A change names only what is different; new files can be made here too.', ...found.map(one => `${one.id}, version ${one.revisions.length + 1}: ${JSON.stringify(one.raw)}`)];
export type MediaWish = 'make' | 'change' | 'build';
/**
 * What the assistant needs for the media the plan says is wanted: the list that lets it make files, and, for a change, what
 * this chat holds. `cards` are those of the conversation, oldest first; `now` those attached to this message.
 */
export async function plannedMedia(wish: MediaWish, message: string, now: readonly AttachmentCard[], cards: ReadonlyArray<AttachmentCard & { designId?: string }>, built?: () => Promise<File | undefined>): Promise<ChatAttachment[]> {
  const once = <T,>(list: readonly T[]) => [...new Set(list)], ids = (key: 'pictureId' | 'videoId' | 'designId', list: ReadonlyArray<AttachmentCard & { designId?: string }>) => once(list.flatMap(card => card[key] ?? []));
  const shown = now.flatMap(card => card.pictureId ? [{ id: card.pictureId, name: card.name }] : []), pictures: File[] = [], lines: string[] = [], evidence: ChatAttachment[] = [];
  if (wish === 'build') {
    const shot = await built?.().catch(() => undefined);
    if (shot) { shown.push({ id: keepPicture(shot), name: shot.name }); pictures.push(shot); }
  }
  if (wish === 'change') {
    const designs = (await Promise.all(ids('designId', cards).slice(-3).map(designProject))).flatMap(one => one ?? []);
    if (designs.length) lines.push(...designText(designs));
    const newest = [...cards].reverse().find(card => card.videoId ?? card.pictureId ?? card.designId), earlier = ids('pictureId', cards).filter(id => keptPicture(id) && !shown.some(one => one.id === id)).slice(-12);
    shown.push(...earlier.map(id => ({ id, name: keptPicture(id)!.name })));
    // The newest are sent to be looked at; the others can be used by their id.
    pictures.push(...earlier.slice(-2).map(id => keptPicture(id)!));
    const videos = ids('videoId', cards).flatMap(id => videoSession.find(id) ?? []);
    if (videos.length) lines.push(`Videos and sound of this conversation: ${videos.slice(-12).map(one => `${one.id} "${one.file.name}"${one.index?.duration ? `, ${one.index.duration.toFixed(1)} seconds` : ''}`).join('; ')}.`);
    if (newest?.videoId) evidence.push(...await followUpVideoAttachments(ids('videoId', cards).slice(-2), message, undefined, true));
    if (!shown.length && !lines.length && !evidence.length) lines.push('Nothing made or attached earlier in this conversation is still open on this page. If the change needs it, ask for the file again.');
  }
  lines.push(...allCollections().map(collectionLine));
  const seen = await readyToSend(pictures), list = textAttachment(PICTURE_INDEX_NAME, [pictureIndex(shown), ...lines].join('\n').slice(0, 60_000));
  for (const one of [list, ...seen]) showCards(one, []);
  return [list, ...seen, ...evidence];
}

/**
 * Remembers the pictures of a message under their ids, and when the message is about changing one adds the list the
 * assistant edits from. An earlier picture comes back only for such a request.
 */
export async function pictureAttachments(files: readonly File[], sent: readonly ChatAttachment[], earlier: readonly string[], message: string, withVideo: boolean): Promise<ChatAttachment[]> {
  const stem = (name: string) => name.replace(/\.\w+$/, ''), shown: Array<{ id: string; name: string }> = [];
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    const id = keepPicture(file), attachment = sent.find(one => one.mimeType?.startsWith('image/') && stem(one.name ?? '') === stem(file.name) && !cardsFor(one));
    shown.push({ id, name: file.name });
    if (attachment) showCards(attachment, [{ name: file.name, type: file.type, pictureId: id }]);
  }
  const folders = files.some(file => COLLECTION_NOTE.test(file.name)) ? allCollections().map(collectionLine) : [];
  if (!withVideo && !folders.length && !wantsPictureEdit(message)) return [];
  const again: ChatAttachment[] = [];
  if (!shown.length) for (const id of earlier.slice(-4)) {
    const file = keptPicture(id);
    if (!file) continue;
    const [attachment] = await readyToSend([file]);
    if (!attachment) continue;
    showCards(attachment, [{ name: file.name, type: file.type, pictureId: id, repeated: true }]);
    again.push(attachment);
    shown.push({ id, name: file.name });
  }
  if (!shown.length && !folders.length) return [];
  const list = textAttachment(PICTURE_INDEX_NAME, [...(shown.length ? [pictureIndex(shown)] : []), ...folders].join('\n'));
  showCards(list, []);
  return [list, ...again];
}
