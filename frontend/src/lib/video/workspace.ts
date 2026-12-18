/** How the Workspace chat uses video inspection. */
import { getAccessToken } from '@/lib/api';
import type { ChatAttachment } from '@/lib/api';
import { transcribeVoiceAudio } from '@/lib/voiceApi';
import { readyToSend } from '@/lib/chatUploads';
import { indexVideo, inspect, overviewSheets, sharedSheets } from './engine';
import { describeVideo, mentionsVideo, sheetPlan, speechAnswer, VIDEO_INDEX_NAME } from './evidence';
import { videoLimits } from './limits';
import type { VideoRequest } from './requests';
import { createVideoSession, type VideoEntry } from './session';
import { monoAudio, transcribeSamples } from './speech';

export const videoSession = createVideoSession((file, options) => indexVideo(file, options));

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

async function listen(entry: VideoEntry, signal?: AbortSignal) {
  if (entry.speech) return;
  try {
    const token = await getAccessToken();
    if (!token) throw new Error('Sign in to read speech.');
    const speech = await transcribeSamples(await monoAudio(entry.file),
      wav => transcribeVoiceAudio(wav, signal, { freeOnly: true, preparedPcm: true, expectedToken: token }), signal);
    videoSession.keepSpeech(entry.id, speech);
  } catch (error) {
    if (signal?.aborted) throw error;
    videoSession.keepSpeech(entry.id, { segments: [], note: error instanceof Error ? error.message : 'Speech could not be read.' });
  }
}

const asksForSpeech = (message: string) => /\b(?:say|says|said|saying|speak|speech|spoken|voice|narrat\w*|transcri\w*|audio|talk\w*|quote)\b|बोल|आवाज़|آواز/iu.test(message);

/** The video index and overview pictures for one message, ahead of the user's other files. */
export async function videoAttachments(entries: readonly VideoEntry[], otherFiles: number, message: string, signal?: AbortSignal): Promise<ChatAttachment[]> {
  if (!entries.length) return [];
  let videos = await settled(entries.map(entry => entry.id), signal);
  if (asksForSpeech(message) && videos.length <= 3) {
    await Promise.all(videos.map(entry => listen(entry, signal)));
    videos = await settled(entries.map(entry => entry.id), signal);
  }
  const readable = videos.filter((entry): entry is VideoEntry & { index: NonNullable<VideoEntry['index']> } => Boolean(entry.index));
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
export async function followUpVideoAttachments(videoIds: readonly string[], message: string, signal?: AbortSignal): Promise<ChatAttachment[]> {
  const entries = videoIds.flatMap(id => videoSession.find(id) ?? []);
  if (!videoIds.length || !mentionsVideo(message)) return [];
  if (!entries.length) {
    // The page was reloaded, so the videos are gone from this computer's memory: say so rather than answer from recollection.
    const note = textAttachment('video note.txt', 'The videos attached earlier are no longer open on this page and cannot be watched again. If this question needs anything not already said in the conversation, ask the user to attach the video again. Do not guess what it shows.');
    showCards(note, []);
    return [note];
  }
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

/** Carries out the closer looks an answer asked for. One that fails is reported; the others continue. */
export async function lookCloser(requests: readonly VideoRequest[], signal?: AbortSignal): Promise<{ attachments: ChatAttachment[]; notes: string[] }> {
  const notes: string[] = [], pictures: File[] = [], heard: string[] = [];
  for (const request of requests) {
    try {
      if (request.tool === 'transcript') {
        const entry = videoSession.find(request.video);
        if (!entry) throw new Error(`${request.video} is not available in this conversation.`);
        await listen(entry, signal);
        heard.push(speechAnswer(videoSession.find(request.video)!, request.query));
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
  return { attachments, notes: [...notes, ...heard] };
}
