/** Speech and music worked on with models on the person's own device: reading aloud, listening, telling speakers apart, taking a song apart. */
import { askLocal, type SpokenLine } from '@/lib/local/ai';
import { readEdit } from './edits';
import type { MadeFile } from './render';
import type { SpeakRequest, SplitRequest } from './requests';
import { wavBytes, type SpeechSegment } from './speech';

export interface SoundTools { fileOf(id: string): File | undefined; onProgress?: (text: string) => void; signal?: AbortSignal }

async function soundOf(file: File, rate: number, channels: 1 | 2, longest: number): Promise<Float32Array[]> {
  const opener = new AudioContext();
  let sound: AudioBuffer;
  try { sound = await opener.decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('No readable sound was found in this file.'); } finally { void opener.close(); }
  if (sound.duration > longest) throw new Error(`This works for up to ${longest / 60} minutes at a time. Cut out the part that matters first.`);
  const room = new OfflineAudioContext(channels, Math.max(1, Math.ceil(sound.duration * rate)), rate), source = room.createBufferSource();
  source.buffer = sound; source.connect(room.destination); source.start();
  const done = await room.startRendering();
  return Array.from({ length: channels }, (_, i) => done.getChannelData(i));
}
function stereoWav([left, right]: readonly [Float32Array, Float32Array], rate: number): ArrayBuffer {
  const both = new Float32Array(left.length * 2);
  let most = 1;
  for (let i = 0; i < left.length; i += 1) { both[i * 2] = left[i]!; both[i * 2 + 1] = right[i]!; most = Math.max(most, Math.abs(left[i]!), Math.abs(right[i]!)); }
  if (most > 1) for (let i = 0; i < both.length; i += 1) both[i]! /= most;
  const bytes = wavBytes(both, rate), view = new DataView(bytes);
  view.setUint16(22, 2, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true);
  return bytes;
}
/** The sound in the format asked for, written and checked by the same maker as every other sound file. */
async function saved(wav: ArrayBuffer, name: string, seconds: number, signal?: AbortSignal): Promise<MadeFile> {
  const file = new File([wav], name.replace(/\.\w+$/, '.wav'), { type: 'audio/wav' });
  if (/\.wav$/i.test(name)) return { file, seconds, notes: [] };
  const edit = readEdit({ parts: [{ video: 'V1' }], name, format: name.split('.').pop() }, { region: () => undefined, video: () => 'V1' });
  if (typeof edit === 'string') return { file, seconds, notes: [] };
  const { makeFile } = await import('./render');
  try { return await makeFile(edit, { fileOf: () => file, cuesOf: async () => ({ cues: [] }), quietOf: async () => [], ...(signal ? { signal } : {}) }); } catch (error) {
    if (signal?.aborted) throw error;
    return { file, seconds, notes: ['This browser cannot write that sound format, so it was saved as WAV.'] };
  }
}

export async function spokenFile(request: SpeakRequest, { signal, onProgress }: SoundTools): Promise<MadeFile & { lines: SpokenLine[] }> {
  const { samples, rate, lines } = await askLocal('speak', { text: request.text, language: request.language, voice: request.voice, speed: request.speed }, { signal, onProgress: (text, part) => onProgress?.(part === undefined ? `${text}…` : `Reading aloud for ${request.name}… ${Math.round(part * 100)}%`) });
  if (samples.length < rate / 10 || !samples.some(value => Math.abs(value) > 0.01)) throw new Error('No sound came out, so nothing is offered.');
  return { ...await saved(wavBytes(samples, rate), request.name, samples.length / rate, signal), lines };
}

export async function splitFiles(request: SplitRequest, { fileOf, signal, onProgress }: SoundTools): Promise<MadeFile[]> {
  const file = fileOf(request.video);
  if (!file) throw new Error(`${request.video} is not open on this page any more. Attach it again.`);
  const RATE = 44_100, [left, right] = await soundOf(file, RATE, 2, 10 * 60) as [Float32Array, Float32Array];
  const parts = await askLocal('stems', { left, right }, { signal, onProgress: (text, part) => onProgress?.(part === undefined ? `${text}…` : `Taking ${request.video} apart… ${Math.round(part * 100)}%`) });
  // Everything but the singer, added up from what was heard as something else.
  const music = [0, 1].map(side => parts.drums[side as 0].map((value, i) => value + parts.bass[side as 0][i]! + parts.other[side as 0][i]!)) as unknown as [Float32Array, Float32Array];
  const all = { voice: parts.voice, music, drums: parts.drums, bass: parts.bass, instruments: parts.other }, wanted = request.want === 'all' ? Object.keys(all) as Array<keyof typeof all> : [request.want], stem = request.name.replace(/\.\w+$/, ''), kind = request.name.split('.').pop();
  const out: MadeFile[] = [];
  for (const one of wanted) out.push(await saved(stereoWav(all[one], RATE), `${wanted.length > 1 ? `${stem} ${one}` : stem}.${kind}`, left.length / RATE, signal));
  return out;
}

export async function hearLocally(file: File, signal?: AbortSignal): Promise<SpeechSegment[]> {
  const [samples] = await soundOf(file, 16_000, 1, 30 * 60), words = await askLocal('hear', { samples: samples! }, { signal }), lines: SpeechSegment[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last && word.start - last.end < 0.8 && last.text.length < 70 && !/[.!?。।؟]$/.test(last.text)) { last.end = word.end; last.text = `${last.text}${word.text}`; } else lines.push({ start: word.start, end: word.end, text: word.text.trimStart() });
  }
  return lines;
}
export async function speakersIn(file: File, signal?: AbortSignal) { const [samples] = await soundOf(file, 16_000, 1, 30 * 60); return askLocal('speakers', { samples: samples! }, { signal }); }
