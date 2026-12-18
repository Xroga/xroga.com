/** Speech in a video, read in short pieces so every line keeps its time range. */
import { videoLimits } from './limits';

export interface SpeechSegment { start: number; end: number; text: string }
const RATE = 22_050;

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
  try { decoded = await decoder.decodeAudioData(bytes); } catch { throw new Error('No readable sound track was found in this video.'); } finally { void decoder.close(); }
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
  transcribe: (wav: Blob) => Promise<string>,
  signal?: AbortSignal,
): Promise<{ segments: SpeechSegment[]; note?: string }> {
  const size = videoLimits.speechChunkSeconds * RATE, segments: SpeechSegment[] = [];
  for (let at = 0; at < samples.length; at += size) {
    if (signal?.aborted) throw new DOMException('Video reading was stopped.', 'AbortError');
    const piece = samples.subarray(at, at + size);
    if (piece.length < RATE / 2 || isSilent(piece)) continue;
    const start = at / RATE, end = (at + piece.length) / RATE;
    try {
      const text = (await transcribe(new Blob([wavBytes(piece)], { type: 'audio/wav' }))).trim();
      if (text) segments.push({ start, end, text });
    } catch (error) {
      // What was already heard is kept, and the gap is said plainly.
      const reason = error instanceof Error ? error.message : 'Speech reading failed.';
      return { segments, note: `Speech after ${Math.floor(start)} seconds could not be read: ${reason}` };
    }
  }
  return { segments };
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
