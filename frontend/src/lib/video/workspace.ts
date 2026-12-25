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
import { keepPicture, keptPicture, pictureIndex, PICTURE_INDEX_NAME, wantsNewMedia, wantsPictureEdit } from './pictures';
import type { VideoRequest } from './requests';
import { createVideoSession, type VideoEntry } from './session';
import { keepMade, type MadeCard } from './made';
import { quietSpans } from './sound';
import { indexSound, monoAudio, SPEECH_RATE, transcribeSamples } from './speech';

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
  const hear = videos.length <= 3 && asksForSpeech(message) ? videos : videos.filter(entry => isAudioFile(entry.file)).slice(0, 3);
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
export async function followUpVideoAttachments(videoIds: readonly string[], message: string, signal?: AbortSignal, asked = false): Promise<ChatAttachment[]> {
  const entries = videoIds.flatMap(id => videoSession.find(id) ?? []);
  if (!videoIds.length || (!asked && !mentionsVideo(message))) return [];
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
export async function lookCloser(requests: readonly VideoRequest[], signal?: AbortSignal): Promise<{ attachments: ChatAttachment[]; notes: string[]; files: MadeCard[] }> {
  const notes: string[] = [], pictures: File[] = [], heard: string[] = [], files: MadeCard[] = [];
  for (const request of requests) {
    try {
      if (request.tool === 'footage') {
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
      } else if (request.tool === 'watch') {
        const { watchFile } = await import('./render'), { facts, picture, table } = await watchFile(request.video, videoSession.find(request.video)?.file, request, signal);
        const blob = await new Promise<Blob | null>(resolve => { picture.toBlob(resolve, 'image/jpeg', 0.85); });
        if (blob) { const file = new File([blob], `movement in ${request.video}.jpg`, { type: 'image/jpeg' }); pictures.push(file); files.push(keepMade({ file, width: picture.width, height: picture.height, notes: [] }, undefined, keepPicture(file))); }
        files.push(keepMade({ file: new File([table], `movement in ${request.video}.csv`, { type: 'text/csv' }), notes: facts }));
        notes.push(...facts, `A picture of where things moved in ${request.video}, and a table of each one, were made and shown to the person.`);
      } else if (request.tool === 'transcript') {
        const entry = videoSession.find(request.video);
        if (!entry) throw new Error(`${request.video} is not available in this conversation.`);
        await listen(entry, signal);
        heard.push(speechAnswer(videoSession.find(request.video)!, request.query, request.lines));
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

/** Makes the files an answer asked for, one after another. One that fails is reported; the others are still made. */
export async function makeFiles(edits: readonly EditRequest[], onProgress?: (text: string) => void, signal?: AbortSignal): Promise<{ files: MadeCard[]; failed: string[] }> {
  const files: MadeCard[] = [], failed: string[] = [];
  // The media code is large, so it is loaded only when something is made.
  const { makeFile } = await import('./render');
  for (const edit of edits.flatMap(apart)) {
    onProgress?.(`Making ${edit.name}…`);
    let shown = -1;
    try {
      const made = await makeFile(edit, {
        signal,
        fileOf: id => videoSession.find(id)?.file ?? keptPicture(id),
        async cuesOf(id) {
          const entry = videoSession.find(id);
          if (!entry) return { cues: [] };
          onProgress?.(`Listening to ${id} for ${edit.name}…`);
          await listen(entry, signal);
          const speech = videoSession.find(id)?.speech, cues = evenLines(speech?.segments ?? []);
          const notes = [speech?.note, cues.estimated ? `The caption times of ${id} are estimated, because the speech service gave none for each line.` : undefined].filter(Boolean);
          return { cues: cues.lines, ...(notes.length ? { note: notes.join(' ') } : {}) };
        },
        quietOf: async id => { const entry = videoSession.find(id); return entry ? quietSpans(await monoAudio(entry.file), SPEECH_RATE) : []; },
        onProgress(part) { const percent = Math.floor(part * 20) * 5; if (percent > shown) { shown = percent; onProgress?.(`Making ${edit.name}… ${percent}%`); } },
      });
      const used = [...new Set([...edit.parts.map(part => part.video), ...edit.withs.map(one => one.video)])].flatMap(id => credits.get(id) ?? []);
      if (used.length) made.notes.push(`Real footage used: ${used.join('; ')}.`);
      const media = /^(video|audio)\//.test(made.file.type);
      files.push(keepMade(made, media ? videoSession.keep(made.file) : undefined, made.file.type.startsWith('image/') && made.file.type !== 'image/gif' ? keepPicture(made.file) : undefined));
    } catch (error) {
      if (signal?.aborted) throw error;
      failed.push(`${edit.name}: ${error instanceof Error ? error.message : 'it could not be made.'}`);
    }
  }
  return { files, failed };
}

/** Lets the assistant make a video, picture or sound for a message that brings nothing with it. */
export function newMediaAttachments(message: string): ChatAttachment[] {
  if (!wantsNewMedia(message)) return [];
  const list = textAttachment(PICTURE_INDEX_NAME, pictureIndex([]));
  showCards(list, []);
  return [list];
}

/** What an answer gets when it asks for the file tools: the media of this message, else of the conversation, else an empty list to make something new from. */
export async function fileTools(sent: readonly ChatAttachment[], before: ReadonlyArray<{ videoId?: string; pictureId?: string }>, message: string, signal?: AbortSignal): Promise<ChatAttachment[]> {
  const ids = (list: ReadonlyArray<string | undefined>) => [...new Set(list.flatMap(id => id ?? []))];
  const own = sent.flatMap(one => cardsFor(one) ?? []), pictures = own.flatMap(card => card.pictureId ? [{ id: card.pictureId, name: card.name }] : []);
  let list: ChatAttachment[];
  if (pictures.length) list = [textAttachment(PICTURE_INDEX_NAME, pictureIndex(pictures))];
  else list = [...await followUpVideoAttachments(ids(before.map(one => one.videoId)), message, signal, true), ...await pictureAttachments([], [], ids(before.map(one => one.pictureId)), message, true)];
  if (!list.length) list = [textAttachment(PICTURE_INDEX_NAME, pictureIndex([]))];
  for (const one of list) if (!cardsFor(one)) showCards(one, []);
  return list;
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
  if (!withVideo && !wantsPictureEdit(message)) return [];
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
  if (!shown.length) return [];
  const list = textAttachment(PICTURE_INDEX_NAME, pictureIndex(shown));
  showCards(list, []);
  return [list, ...again];
}
