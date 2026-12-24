/** Speech in a video, read in short pieces so every line keeps its time range. */
import { videoLimits } from './limits';
import { speechPieces } from './sound';

export interface SpeechSegment { start: number; end: number; text: string }
export const SPEECH_RATE = 22_050;
const RATE = SPEECH_RATE;
/** What was heard in one piece, with the times of its lines when the service gave them. */
export type Heard = string | { text: string; lines?: readonly SpeechSegment[] };

/** 16-bit mono WAV, the one shape the speech service accepts. */
export function wavBytes(samples: Float32Array, rate = RATE): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i += 1) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  return buffer;
}

/** Quiet pieces are not sent: there is nothing to transcribe in them. */
export function isSilent(samples: Float32Array): boolean {
  let energy = 0;
  for (let i = 0; i < samples.length; i += 1) energy += (samples[i]! * 32767) ** 2;
  return !samples.length || energy / samples.length < 400;
}

export async function monoAudio(file: File): Promise<Float32Array> {
  if (file.size > videoLimits.speechBytes) throw new Error('Speech can be read from videos up to 512 MB.');
  const bytes = await file.arrayBuffer();
  const decoder = new AudioContext();
  let decoded: AudioBuffer;
  try { decoded = await decoder.decodeAudioData(bytes); } catch { throw new Error('No readable sound track was found in this file.'); } finally { void decoder.close(); }
  if (decoded.duration > videoLimits.speechSeconds) throw new Error('Speech can be read from videos up to 30 minutes.');
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

export async function transcribeSamples(
  samples: Float32Array,
  transcribe: (wav: Blob) => Promise<Heard>,
  signal?: AbortSignal,
): Promise<{ segments: SpeechSegment[]; note?: string }> {
  // Cut where it is quiet, so no word is lost between two pieces.
  const pieces = speechPieces(samples, RATE, videoLimits.speechChunkSeconds);
  const heard: SpeechSegment[][] = pieces.map(() => []);
  const failures: Array<{ start: number; reason: string }> = [];
  let next = 0;
  const work = async () => {
    while (next < pieces.length && !failures.length) {
      if (signal?.aborted) throw new DOMException('Video reading was stopped.', 'AbortError');
      const at = next++, { from, to } = pieces[at]!, piece = samples.subarray(from, to), start = from / RATE, end = to / RATE;
      if (piece.length < RATE / 2 || isSilent(piece)) continue;
      try {
        const answer = await inTurn(() => transcribe(new Blob([wavBytes(piece)], { type: 'audio/wav' })), signal);
        const text = (typeof answer === 'string' ? answer : answer.text).trim(), lines = typeof answer === 'string' ? undefined : answer.lines;
        heard[at] = lines?.length ? lines.map(line => ({ start: start + line.start, end: Math.min(end, start + line.end), text: line.text })) : text ? [{ start, end, text }] : [];
      } catch (error) {
        if (signal?.aborted) throw error;
        // What was already heard is kept, and the gap is said plainly.
        failures.push({ start, reason: error instanceof Error ? error.message : 'Speech reading failed.' });
      }
    }
  };
  await Promise.all([work(), work()]);
  const segments = heard.flat(), failed = failures.sort((a, b) => a.start - b.start)[0];
  return failed ? { segments, note: `Speech after ${Math.floor(failed.start)} seconds could not be read completely: ${failed.reason}` } : { segments };
}

// The speech service takes two requests of one person at a time, whatever they are for.
let busy = 0;
const queue: Array<() => void> = [];
async function inTurn<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (busy >= 2) await new Promise<void>(resolve => queue.push(resolve));
  busy += 1;
  try {
    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) throw new DOMException('Video reading was stopped.', 'AbortError');
      try { return await run(); } catch (error) {
        // Another tab or the microphone is using the service: the piece is asked again once that is done.
        if ((error as { data?: { code?: unknown } } | null)?.data?.code !== 'VOICE_BUSY' || attempt >= 4) throw error;
        await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
  } finally { busy -= 1; queue.shift()?.(); }
}

const plain = (value: string) => value.normalize('NFKC').toLocaleLowerCase();

/** Segments that contain the most words of the query, in time order; every segment when nothing is asked. */
export function searchSpeech(segments: readonly SpeechSegment[], query?: string): SpeechSegment[] {
  const words = plain(query ?? '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(word => word.length > 1);
  if (!words.length) return [...segments];
  const scored = segments.map(segment => ({ segment, score: words.filter(word => plain(segment.text).includes(word)).length }));
  const best = Math.max(0, ...scored.map(item => item.score));
  return best ? scored.filter(item => item.score >= Math.ceil(best / 2)).map(item => item.segment) : [];
}

/** The length of a sound recording. It has no pictures, so there is nothing else to look at. */
export async function indexSound(file: File) {
  if (file.size > videoLimits.bytes) throw new Error('Recordings up to 512 MB can be read.');
  const url = URL.createObjectURL(file), sound = document.createElement('audio');
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('This recording took too long to open.')), videoLimits.frameWaitMs);
      const done = () => { if (Number.isFinite(sound.duration)) { clearTimeout(timer); resolve(sound.duration); } };
      sound.onloadedmetadata = () => { done(); if (!Number.isFinite(sound.duration)) sound.currentTime = 1e101; };
      sound.ondurationchange = done;
      sound.onerror = () => { clearTimeout(timer); reject(new Error('This sound format could not be read. MP3, M4A and WAV work.')); };
      sound.preload = 'metadata';
      sound.src = url;
    });
    if (duration <= 0) throw new Error('This recording is empty.');
    return { duration, width: 0, height: 0, scanned: 0, shots: [], pacing: { shots: 0, cutsPerMinute: 0, meanShotSeconds: 0, medianShotSeconds: 0 }, motion: [], keyframes: [], stills: [], thumbnail: '' };
  } finally { sound.removeAttribute('src'); sound.load(); URL.revokeObjectURL(url); }
}
