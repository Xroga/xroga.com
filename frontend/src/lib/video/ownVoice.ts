/**
 * The person's own voice, and only theirs. It can be taken from nothing but a live recording on this page, in which numbers
 * chosen at that moment are read aloud, so a recording of somebody else cannot be used. It stays in this tab's memory: it is
 * not saved, sent or offered to anyone, and closing the page forgets it.
 */
import { askLocal } from '@/lib/local/ai';
import { atRate } from './hearing';

export interface OwnVoice { print: Float32Array; /** The ready voice nearest in height, which says the words first. */ near: string }
export interface VoiceAsk { numbers: string[]; give(voice: OwnVoice): void; refuse(): void }
let kept: OwnVoice | undefined, asking: VoiceAsk | undefined;
const watchers = new Set<() => void>();
const say = (next?: VoiceAsk) => { asking = next; for (const one of watchers) one(); };
export const voiceAsk = () => asking;
export const watchVoiceAsk = (one: () => void) => { watchers.add(one); return () => { watchers.delete(one); }; };
export const forgetOwnVoice = () => { kept = undefined; };

/** Four groups of four numbers that nobody could have recorded before. */
export function freshNumbers(random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32): string[] {
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => Math.floor(random() * 10)).join(' '));
}
export async function ownVoice(signal?: AbortSignal): Promise<OwnVoice> {
  if (kept) return kept;
  if (!watchers.size) throw new Error('Your own voice can only be given on the Workspace page, where you read a few numbers aloud.');
  if (asking) throw new Error('Your voice is already being asked for.');
  const voice = await new Promise<OwnVoice | undefined>(done => {
    const stop = () => done(undefined);
    signal?.addEventListener('abort', stop, { once: true });
    say({ numbers: freshNumbers(), give: done, refuse: stop });
  }).finally(() => say());
  signal?.throwIfAborted();
  if (!voice) throw new Error('Your voice was not given, so nothing was made with it. One of the ready voices can be used instead.');
  return kept = voice;
}

// How the numbers 0 to 9 are said, with common spellings; writing systems may also use their own numerals.
const WORDS = ['zero oh cero zéro null nul zéro ноль нуль sıfır शून्य صفر صِفر 零 〇 ゼロ れい 영 공 nol zerou không noll nolla', 'one uno una un une ein eins один одна bir एक ایک واحد 一 いち 일 satu um uma een één jeden ett en một moja', 'two dos deux zwei два две iki दो دو اثنان 二 两 に 이 dua dois duas twee dwa två to hai mbili due', 'three tres trois drei три üç तीन تین ثلاثة 三 さん 삼 tiga três drie trzy tre ba tatu', 'four cuatro quatre vier четыре dört चार چار أربعة اربعة 四 よん し 사 empat quatro cztery fyra fire bốn nne quattro for', 'five cinco cinq fünf fuenf пять beş पांच पाँच پانچ خمسة 五 ご 오 lima vijf pięć fem năm tano cinque', 'six seis sechs шесть altı छह छः छे چھ ستة 六 ろく 육 enam zes sześć sex seks sáu sita sei', 'seven siete sept sieben семь yedi सात سات سبعة 七 なな しち 칠 tujuh sete zeven siedem sju syv bảy saba sette', 'eight ocho huit acht восемь sekiz आठ آٹھ ثمانية 八 はち 팔 delapan oito osiem åtta otte tám nane otto ate', 'nine nueve neuf neun девять dokuz नौ نو تسعة 九 きゅう く 구 sembilan nove negen dziewięć nio ni chín tisa'].map(row => row.split(' '));
/** The numbers in what was heard, in order. */
export function numbersIn(text: string): string {
  let out = '';
  const plain = text.normalize('NFKC').toLowerCase().replace(/[०-९]/g, one => String(one.charCodeAt(0) - 0x966)).replace(/[٠-٩]/g, one => String(one.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, one => String(one.charCodeAt(0) - 0x6f0));
  for (const [word] of plain.matchAll(/\d|[\p{L}\p{M}〇]+/gu)) {
    if (/^\d$/.test(word)) { out += word; continue; }
    const digit = WORDS.findIndex(row => row.includes(word));
    if (digit >= 0) { out += digit; continue; }
    // Some languages write no spaces between words.
    if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(word)) for (const sign of word) { const one = WORDS.findIndex(row => row.includes(sign)); if (one >= 0) out += one; }
  }
  return out;
}
/** How many of the wanted numbers were said in the right order. */
export function inOrder(wanted: string, heard: string): number {
  let row = new Array<number>(heard.length + 1).fill(0);
  for (const one of wanted) { const next = [0]; for (let i = 1; i <= heard.length; i += 1) next[i] = heard[i - 1] === one ? row[i - 1]! + 1 : Math.max(row[i]!, next[i - 1]!); row = next; }
  return row.at(-1)!;
}
/** The usual height of a voice in Hz, from the strongest repetition in its loud moments. */
export function voiceHeight(samples: Float32Array, rate: number): number {
  const size = Math.round(rate * 0.04), found: number[] = [];
  for (let from = 0; from + size * 2 < samples.length; from += Math.round(rate * 0.05)) {
    let power = 0; for (let i = 0; i < size; i += 1) power += samples[from + i]! ** 2;
    if (power / size < 2e-4) continue;
    let best = 0, lag = 0;
    for (let shift = Math.floor(rate / 400); shift < rate / 65; shift += 1) { let sum = 0, other = 0; for (let i = 0; i < size; i += 2) { sum += samples[from + i]! * samples[from + i + shift]!; other += samples[from + i + shift]! ** 2; } const same = sum / (Math.sqrt(power / 2 * other) || 1); if (same > best + 0.03) { best = same; lag = shift; } }
    if (best > 0.6) found.push(rate / lag);
  }
  return found.sort((a, b) => a - b)[found.length >> 1] ?? 0;
}

/** Checks the live recording and takes the sound of the voice from it. */
export async function voiceFrom(samples: Float32Array, rate: number, numbers: readonly string[]): Promise<OwnVoice> {
  if (samples.length < rate * 5) throw new Error('That was too short. Read all the numbers slowly, one after another.');
  const wanted = numbers.join(' ').replace(/\D/g, ''), heard = numbersIn((await askLocal('hear', { samples: await atRate(samples, rate, 16_000) })).map(line => line.text).join(' '));
  if (inOrder(wanted, heard) < wanted.length * 0.65 || heard.length > wanted.length * 1.8) throw new Error('The numbers could not be heard clearly. Go to a quiet place and read them one by one, in order.');
  const plain = await atRate(samples, rate, 22_050), height = voiceHeight(plain, 22_050);
  return { print: await askLocal('tone', { samples: plain }), near: height && height < 160 ? 'M1' : 'F1' };
}

/** Records the microphone as plain sound until stopped. */
export async function recordVoice(): Promise<{ stop(): Promise<{ samples: Float32Array; rate: number }>; cancel(): void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } }), recorder = new MediaRecorder(stream), parts: Blob[] = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  recorder.start();
  const release = () => stream.getTracks().forEach(track => track.stop());
  return {
    async stop() {
      await new Promise<void>(done => { recorder.onstop = () => done(); recorder.stop(); });
      release();
      const room = new AudioContext();
      try { const sound = await room.decodeAudioData(await new Blob(parts, { type: recorder.mimeType }).arrayBuffer()); return { samples: sound.getChannelData(0).slice(), rate: sound.sampleRate }; } finally { void room.close(); }
    },
    cancel() { if (recorder.state !== 'inactive') recorder.stop(); release(); },
  };
}
