/** The large part of the media tool, loaded with the first file it works on. */
import { isAudioFile } from '@/lib/chatUploads';
import { evenLines } from '@/lib/video/cues';
import { indexVideo, inspect, overviewSheets } from '@/lib/video/engine';
import { describeVideo, speechAnswer } from '@/lib/video/evidence';
import { makeFile, watchFile } from '@/lib/video/render';
import type { VideoEntry } from '@/lib/video/session';
import { quietSpans } from '@/lib/video/sound';
import { indexSound, monoAudio, SPEECH_RATE } from '@/lib/video/speech';
import { apart, hear } from '@/lib/video/workspace';
import type { MediaWork } from './media';

/** Several pictures as one, because one travels with a step. */
async function together(files: readonly File[]): Promise<string | undefined> {
  if (!files.length) return undefined;
  const maps = await Promise.all(files.map(file => createImageBitmap(file)));
  const columns = Math.ceil(Math.sqrt(maps.length)), rows = Math.ceil(maps.length / columns);
  const wide = Math.max(...maps.map(one => one.width)), high = Math.max(...maps.map(one => one.height)), scale = Math.min(1, 2200 / Math.max(wide * columns, high * rows));
  const canvas = document.createElement('canvas'), context = (canvas.width = Math.round(wide * columns * scale), canvas.height = Math.round(high * rows * scale), canvas.getContext('2d')!);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  maps.forEach((one, i) => { context.drawImage(one, (i % columns) * wide * scale, Math.floor(i / columns) * high * scale, one.width * scale, one.height * scale); one.close(); });
  // A step carries a picture of up to 3,000,000 characters.
  for (const quality of [0.88, 0.75, 0.6, 0.4]) { const url = canvas.toDataURL('image/jpeg', quality); if (url.length < 2_900_000) return url; }
  return undefined;
}

const entryOf = (id: string, file: File, more: Partial<VideoEntry> = {}): VideoEntry => ({ id, key: id, file, status: 'ready', progress: 1, ...more });

export const mediaWork: MediaWork = {
  async make(edit, files, signal) {
    const made = [];
    for (const one of apart(edit)) made.push(await makeFile(one, {
      signal,
      fileOf: id => files.get(id),
      async cuesOf(id) {
        const file = files.get(id);
        if (!file) return { cues: [] };
        const speech = await hear(file, signal), cues = evenLines(speech.segments);
        const notes = [speech.note, cues.estimated ? `The caption times of ${id} are estimated.` : undefined].filter(Boolean);
        return { cues: cues.lines, ...(notes.length ? { note: notes.join(' ') } : {}) };
      },
      quietOf: async id => { const file = files.get(id); return file ? quietSpans(await monoAudio(file), SPEECH_RATE) : []; },
    }));
    return made;
  },
  async look(request, files, signal) {
    if (!request) {
      const facts: string[] = [], pictures: File[] = [];
      for (const [id, file] of files) {
        if (id.startsWith('P')) { pictures.push(file); facts.push(`${id} is ${file.name}.`); continue; }
        const index = await (isAudioFile(file) ? indexSound(file) : indexVideo(file, { signal, batch: files.size > 5 }));
        facts.push(describeVideo(entryOf(id, file, { index })));
        if (index.width) pictures.push(...await overviewSheets(id, index, 1));
      }
      return { facts, image: await together(pictures) };
    }
    if (request.tool === 'transcript') {
      const file = files.get(request.video);
      if (!file) throw new Error(`${request.video} is not named in files.`);
      return { facts: [speechAnswer(entryOf(request.video, file, { speech: await hear(file, signal) }), request.query, request.lines)] };
    }
    if (request.tool === 'watch') {
      const { facts, picture, table } = await watchFile(request.video, files.get(request.video), request, signal);
      return { facts, image: picture.toDataURL('image/jpeg', 0.85), table: new File([table], `movement in ${files.get(request.video)!.name.replace(/\.\w+$/, '')}.csv`, { type: 'text/csv' }) };
    }
    // Searching a folder of photos or for free footage is done in the chat, not on a file of this computer.
    if (request.tool === 'find' || request.tool === 'footage') throw new Error('look is one of frames, window, zoom, compare, transcript or watch, with its video and times.');
    const found = await inspect(request, id => files.get(id), signal);
    return { facts: found.notes, image: await together(found.files) };
  },
};
