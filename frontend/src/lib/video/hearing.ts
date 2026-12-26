/** Speech and music worked on with models on the person's own device: reading aloud, listening, telling speakers apart, taking a song apart. */
import { askLocal, type SpokenLine } from '@/lib/local/ai';
import { readEdit } from './edits';
import { ownVoice } from './ownVoice';
import type { MadeFile } from './render';
import { OWN_VOICE, type SpeakRequest, type SplitRequest } from './requests';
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
async function saved(wav: ArrayBuffer, name: string, seconds: number, signal?: AbortSignal, comment?: string): Promise<MadeFile> {
  const file = new File([wav], name.replace(/\.\w+$/, '.wav'), { type: 'audio/wav' });
  if (/\.wav$/i.test(name)) return { file, seconds, notes: [] };
  const edit = readEdit({ ...(comment ? { tags: { comment } } : {}), parts: [{ video: 'V1' }], name, format: name.split('.').pop() }, { region: () => undefined, video: () => 'V1' });
  if (typeof edit === 'string') return { file, seconds, notes: [] };
  const { makeFile } = await import('./render');
  try { return await makeFile(edit, { fileOf: () => file, cuesOf: async () => ({ cues: [] }), quietOf: async () => [], ...(signal ? { signal } : {}) }); } catch (error) {
    if (signal?.aborted) throw error;
    return { file, seconds, notes: ['This browser cannot write that sound format, so it was saved as WAV.'] };
  }
}

const MADE_HERE = 'Speech made by a computer in the voice of the person who asked for it, given live and with their consent.';
type Said = { samples: Float32Array; rate: number; lines: SpokenLine[] };
/** One text read aloud; in the person's own voice it is first said by the nearest ready one and then given their sound. */
async function sayIt(input: { text: string; language: string; voice: string; speed: number }, options: Parameters<typeof askLocal>[2]): Promise<Said> {
  if (input.voice !== OWN_VOICE) return askLocal('speak', input, options);
  const own = await ownVoice(options?.signal), spoken = await askLocal('speak', { ...input, voice: own.near }, options), made = await askLocal('likeVoice', { samples: await atRate(spoken.samples, spoken.rate, 22_050), like: own.print }, { ...(options?.signal ? { signal: options.signal } : {}), onProgress: text => options?.onProgress?.(text) });
  return { ...made, lines: spoken.lines };
}
export async function atRate(samples: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (from === to) return samples;
  const room = new OfflineAudioContext(1, Math.max(1, Math.ceil(samples.length * to / from)), to), source = room.createBufferSource(), sound = room.createBuffer(1, samples.length, from);
  sound.copyToChannel(samples as Float32Array<ArrayBuffer>, 0); source.buffer = sound; source.connect(room.destination); source.start();
  return (await room.startRendering()).getChannelData(0);
}

/** Several voices one after another, or each at its own time. What is too long for its time is said faster, as far as it stays clear. */
async function spokenLines(request: SpeakRequest & { lines: NonNullable<SpeakRequest['lines']> }, { signal, onProgress }: SoundTools): Promise<MadeFile & { lines: SpokenLine[] }> {
  const said: Array<{ at: number; samples: Float32Array }> = [], lines: SpokenLine[] = [], late: number[] = [];
  let rate = 0, free = 0;
  for (const [i, line] of request.lines.entries()) {
    const say = (speed: number) => sayIt( { text: line.text, language: line.language, voice: line.voice, speed }, { signal, onProgress: (text, part) => onProgress?.(part === undefined ? `${text}…` : `Reading aloud for ${request.name}… line ${i + 1} of ${request.lines.length}`) });
    let spoken = await say(request.speed);
    rate ||= spoken.rate;
    if (spoken.rate !== rate) spoken = { ...spoken, samples: await atRate(spoken.samples, spoken.rate, rate), rate };
    const room = line.end !== undefined && line.start !== undefined ? line.end - line.start : undefined, long = spoken.samples.length / spoken.rate;
    if (room && long > room * 1.03 && request.speed < 1.5) { spoken = await say(Math.min(1.5, request.speed * long / room)); if (spoken.rate !== rate) spoken = { ...spoken, samples: await atRate(spoken.samples, spoken.rate, rate), rate }; }
    const at = Math.max(line.start ?? (i ? free + 0.25 : 0), free);
    if (line.start !== undefined && at - line.start > 0.4) late.push(i + 1);
    said.push({ at, samples: spoken.samples });
    free = at + spoken.samples.length / rate;
    lines.push({ start: at, end: free, text: line.text });
  }
  const whole = new Float32Array(Math.ceil(free * rate));
  for (const { at, samples } of said) whole.set(samples.subarray(0, whole.length - Math.round(at * rate)), Math.round(at * rate));
  if (!whole.some(value => Math.abs(value) > 0.01)) throw new Error('No sound came out, so nothing is offered.');
  const own = request.lines.some(line => line.voice === OWN_VOICE), made = await saved(wavBytes(whole, rate), request.name, whole.length / rate, signal, own ? MADE_HERE : undefined);
  if (own) made.notes.push('Made by a computer in your own voice. Say so where you publish it.');
  if (late.length) made.notes.push(`Line ${late.slice(0, 12).join(', ')} could only begin after the line before had ended, so it comes a little late. Shorter words help.`);
  return { ...made, lines };
}
export async function spokenFile(request: SpeakRequest, { signal, onProgress, fileOf }: SoundTools): Promise<MadeFile & { lines: SpokenLine[] }> {
  if (request.lines) return spokenLines({ ...request, lines: request.lines }, { signal, onProgress, fileOf });
  const { samples, rate, lines } = await sayIt({ text: request.text, language: request.language, voice: request.voice, speed: request.speed }, { signal, onProgress: (text, part) => onProgress?.(part === undefined ? `${text}…` : `Reading aloud for ${request.name}… ${Math.round(part * 100)}%`) });
  if (samples.length < rate / 10 || !samples.some(value => Math.abs(value) > 0.01)) throw new Error('No sound came out, so nothing is offered.');
  const own = request.voice === OWN_VOICE, made = await saved(wavBytes(samples, rate), request.name, samples.length / rate, signal, own ? MADE_HERE : undefined);
  if (own) made.notes.push('Made by a computer in your own voice. Say so where you publish it.');
  return { ...made, lines };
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
