// Workspace-style dictation for the Xroga panel: raw microphone samples (an audio worklet, no recorder container) are cut
// at pauses into short segments, each segment is turned into text WHILE the person is still speaking, and stopping only
// waits for the last one. Ported from the Workspace's voice control (frontend/src/lib/voiceCapture, voiceSegmenter,
// voiceDictation) so both products dictate the same way. Nothing is kept: samples are dropped as soon as a segment is sent.
import { encodeWav } from '@src/ui/voice';
import type { RecordError } from '@src/ui/voice';

export const WORKLET_PATH = '/voice-capture-worklet.js';
/** The Workspace voice endpoint validates this exact rate. */
export const DICTATION_RATE = 22_050;
export const MAX_DICTATION_SECONDS = 3 * 60 * 60;
export const WAVE_HISTORY = 240;
const SEGMENT_TARGET_SECONDS = 14;
const SEGMENT_SEARCH_FROM_SECONDS = 9;
const PAUSE_CUT_MIN_SECONDS = 3;
const PAUSE_SECONDS = 0.5;
const PAUSE_RELATIVE_ENERGY = 0.03;
const PAUSE_FRAME_SECONDS = 0.02;
const FRAME_SECONDS = 0.05;
const SILENCE_MEAN_SQUARE = 2.5e-7;
const MIN_SEGMENT_SECONDS = 0.25;
const MAX_GAIN = 10;
const STRAY_SECONDS = 6;
const MAX_CONCURRENT = 2;
/** A recording this short is also written once as a whole at the end: a sentence heard in one piece is heard better. */
const WHOLE_SECONDS = 30;
/** How long the words wait for that better version once the pieces are written: never a long spinner for it. */
const WHOLE_GRACE_MS = 2_000;

export function dictationSupported(): boolean {
  return typeof AudioContext !== 'undefined' && typeof AudioWorkletNode !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Loudness of one batch of samples, 0..1, for the live waveform. */
export function voiceLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 6);
}

/** Linear resample to the endpoint's rate, as a WAV the voice bridge accepts. */
export function toDictationWav(samples: Float32Array, rate: number): Uint8Array {
  const frames = Math.floor((samples.length * DICTATION_RATE) / rate);
  const out = new Float32Array(frames);
  const step = rate / DICTATION_RATE;
  for (let i = 0; i < frames; i++) {
    const position = i * step;
    if (step > 1) {
      // Averaged over the span each new sample stands for: picking single samples folds high sounds into the speech.
      const end = Math.min(samples.length, position + step);
      let sum = 0;
      for (let at = Math.floor(position); at < end; at++) sum += samples[at] * (Math.min(at + 1, end) - Math.max(at, position));
      out[i] = sum / (end - position);
      continue;
    }
    const left = Math.floor(position);
    const right = Math.min(left + 1, samples.length - 1);
    const fraction = position - left;
    out[i] = samples[left] * (1 - fraction) + samples[right] * fraction;
  }
  // A quiet microphone is turned up before it is sent: faint speech is what gets misheard.
  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  if (peak > 0.001 && peak < 0.5) {
    const gain = Math.min(MAX_GAIN, 0.9 / peak);
    for (let i = 0; i < out.length; i++) out[i] *= gain;
  }
  return encodeWav(out, DICTATION_RATE);
}

/** What the speech server says it heard: the words, and the language it took them for. */
export type Heard = string | { text: string; language?: string };

/** The languages the speech server can be asked to write in. */
const WRITABLE = ['ur', 'hi', 'en', 'ar', 'pa', 'bn', 'fa', 'tr', 'es', 'fr', 'de', 'pt', 'ru', 'zh'];

/** Urdu and Hindi sound the same; only the writing differs. */
const SOUND_ALIKE = ['ur', 'hi'];

/**
 * One reply can itself switch between the Urdu and the Hindi writing part way through. Which to ask for then: the one
 * the person reads, else the one already used, else the one most of the reply is in.
 */
function mixedScripts(text: string, readers: ReadonlySet<string>, spoken?: string): 'ur' | 'hi' | undefined {
  const hindi = text.match(/[\u0900-\u0963\u0970-\u097F]/g)?.length ?? 0;
  const urdu = text.match(/[\u0620-\u064A\u0671-\u06D3]/g)?.length ?? 0;
  if (!hindi || !urdu) return undefined;
  if (readers.has('ur') && !readers.has('hi')) return 'ur';
  if (readers.has('hi') && !readers.has('ur')) return 'hi';
  if (spoken === 'ur' || spoken === 'hi') return spoken;
  return urdu > hindi ? 'ur' : 'hi';
}

/**
 * Automatic detection judges every piece alone, so one recording can come back in two scripts, or a short piece in a
 * language nobody spoke. Such a piece is written again in the language of the rest; for Urdu and Hindi the browser's
 * own languages say which script this person reads. Nobody picks anything.
 */
export function steadyLanguage(
  transcribe: (wav: Uint8Array, language?: string) => Promise<Heard>,
  reads: readonly string[] = [],
): (wav: Uint8Array) => Promise<string> {
  let spoken: string | undefined;
  const readers = new Set(reads.map(tag => tag.split('-')[0].toLowerCase()));
  const open = (heard: Heard) => (typeof heard === 'string' ? { text: heard, language: undefined } : heard);
  return async wav => {
    const first = open(await transcribe(wav));
    const mixed = mixedScripts(first.text, readers, spoken);
    if (mixed) {
      spoken ??= mixed;
      try {
        return open(await transcribe(wav, mixed)).text || first.text;
      } catch {
        return first.text;
      }
    }
    const heard = first.language;
    if (!heard || !WRITABLE.includes(heard)) return first.text;
    const seconds = (wav.length - 44) / 2 / DICTATION_RATE;
    let wanted = heard;
    if (heard === 'hi' && readers.has('ur') && !readers.has('hi')) wanted = 'ur';
    if (heard === 'ur' && readers.has('hi') && !readers.has('ur')) wanted = 'hi';
    const alike = !!spoken && SOUND_ALIKE.includes(spoken) && SOUND_ALIKE.includes(wanted);
    const stray = !!spoken && wanted !== 'en' && seconds <= STRAY_SECONDS;
    if (spoken && wanted !== spoken && (alike || stray)) wanted = spoken;
    else if (!spoken && seconds >= PAUSE_CUT_MIN_SECONDS) spoken = wanted;
    if (wanted === heard) return first.text;
    try {
      return open(await transcribe(wav, wanted)).text || first.text;
    } catch {
      return first.text;
    }
  };
}

export function quietCutIndex(samples: Float32Array, rate: number): number {
  const frame = Math.max(1, Math.round(rate * FRAME_SECONDS));
  let best = Infinity;
  let cut = samples.length;
  for (let at = Math.round(rate * SEGMENT_SEARCH_FROM_SECONDS); at + frame <= samples.length; at += frame) {
    let energy = 0;
    for (let i = at; i < at + frame; i++) energy += samples[i] * samples[i];
    if (energy < best) {
      best = energy;
      cut = at + Math.floor(frame / 2);
    }
  }
  return cut;
}

/** Index to cut at, in the middle of the first pause that starts after PAUSE_CUT_MIN_SECONDS, or -1. */
export function pauseCutIndex(samples: Float32Array, rate: number): number {
  const frame = Math.max(1, Math.round(rate * PAUSE_FRAME_SECONDS));
  const frames = Math.floor(samples.length / frame);
  const need = Math.ceil(PAUSE_SECONDS / PAUSE_FRAME_SECONDS);
  const first = Math.ceil(PAUSE_CUT_MIN_SECONDS / PAUSE_FRAME_SECONDS);
  if (frames < first + need + 5) return -1;
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) sum += samples[i] * samples[i];
    energy[f] = sum / frame;
  }
  const sorted = Array.from(energy).sort((x, y) => x - y);
  const speech = sorted[Math.floor(sorted.length * 0.9)];
  if (!(speech > 1e-6)) return -1;
  const quiet = speech * PAUSE_RELATIVE_ENERGY;
  let run = 0;
  for (let f = first; f < frames - 2; f++) {
    run = energy[f] < quiet ? run + 1 : 0;
    if (run >= need) return Math.floor((f - Math.floor(need / 2)) * frame + frame / 2);
  }
  return -1;
}

export interface Segment {
  seq: number;
  samples: Float32Array;
  rate: number;
}

/** Cuts a stream of samples into non-overlapping segments at quiet moments; every sample is in exactly one segment. */
export function createSegmenter(rate: number, emit: (segment: Segment) => void) {
  let pending: Float32Array[] = [];
  let buffered = 0;
  let seq = 0;
  let emitted = 0;
  const join = () => {
    const all = new Float32Array(buffered);
    let at = 0;
    for (const chunk of pending) {
      all.set(chunk, at);
      at += chunk.length;
    }
    return all;
  };
  const release = (all: Float32Array, cut: number) => {
    emit({ seq: seq++, samples: all.slice(0, cut), rate });
    const rest = all.slice(cut);
    emitted += cut;
    pending = rest.length ? [rest] : [];
    buffered = rest.length;
  };
  return {
    push(chunk: Float32Array) {
      if (!chunk.length) return;
      pending.push(chunk);
      buffered += chunk.length;
      if (buffered >= rate * SEGMENT_TARGET_SECONDS) {
        const all = join();
        release(all, quietCutIndex(all, rate));
      } else if (buffered >= rate * (PAUSE_CUT_MIN_SECONDS + PAUSE_SECONDS + 0.2)) {
        const all = join();
        const cut = pauseCutIndex(all, rate);
        if (cut > 0) release(all, cut);
      }
    },
    flush() {
      if (!buffered) return;
      const all = join();
      release(all, all.length);
    },
    get seconds() {
      return (emitted + buffered) / rate;
    },
  };
}

/** Waits before a failed piece is sent again. */
export const RETRY_DELAYS_MS = [800, 2500, 5000];

/**
 * Ordered upload queue: up to two segments are transcribed at once, the words come back in speaking order. A failed
 * piece is sent again, and while the computer is offline it waits for the network, so speech is not lost.
 */
export function createQueue(transcribe: (wav: Uint8Array) => Promise<string>, delays: readonly number[] = RETRY_DELAYS_MS) {
  const items = new Map<number, { text?: string; error?: unknown; done: boolean; taken?: boolean }>();
  const cancels = new Set<() => void>();
  /** Resolves after the delay, or when the network returns if there is none now. dispose() ends every wait. */
  const pause = (ms: number) => new Promise<void>(resolve => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(timer);
      if (offline) removeEventListener('online', end);
      cancels.delete(end);
      resolve();
    };
    cancels.add(end);
    if (offline) addEventListener('online', end);
    else timer = setTimeout(end, ms);
  });
  const send = async (wav: Uint8Array): Promise<string> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await transcribe(wav);
      } catch (error) {
        if (dead || (attempt >= delays.length && !(typeof navigator !== 'undefined' && navigator.onLine === false))) throw error;
        await pause(delays[Math.min(attempt, delays.length - 1)] ?? 0);
        if (dead) throw error;
      }
    }
  };
  let active = 0;
  let waiting: Array<() => void> = [];
  let jobs: Array<() => void> = [];
  let dead = false;
  const wake = () => {
    if (active || jobs.length) return;
    const release = waiting;
    waiting = [];
    release.forEach(done => done());
  };
  const pump = () => {
    while (!dead && active < MAX_CONCURRENT && jobs.length) jobs.shift()!();
  };
  return {
    add(segment: Segment) {
      const seconds = segment.samples.length / segment.rate;
      let energy = 0;
      for (const value of segment.samples) energy += value * value;
      if (seconds < MIN_SEGMENT_SECONDS || energy / segment.samples.length < SILENCE_MEAN_SQUARE) {
        items.set(segment.seq, { done: true, text: '' });
        return;
      }
      const wav = toDictationWav(segment.samples, segment.rate);
      const item: { text?: string; error?: unknown; done: boolean } = { done: false };
      items.set(segment.seq, item);
      jobs.push(() => {
        active++;
        send(wav)
          .then(text => {
            item.text = text.trim();
          })
          .catch(error => {
            item.error = error ?? new Error('failed');
          })
          .finally(() => {
            item.done = true;
            active--;
            pump();
            wake();
          });
      });
      pump();
    },
    settle: () => (active || jobs.length ? new Promise<void>(resolve => waiting.push(resolve)) : Promise.resolve()),
    result() {
      const ordered = [...items.entries()].sort((a, b) => a[0] - b[0]).map(([, item]) => item);
      const failed = ordered.find(item => item.error !== undefined);
      return { text: ordered.filter(item => !item.taken).map(item => item.text ?? '').filter(Boolean).join(' '), error: failed?.error };
    },
    /** The finished words from the start up to the first piece still waiting, handed out once. */
    takeReady() {
      const words: string[] = [];
      for (const [, item] of [...items.entries()].sort((a, b) => a[0] - b[0])) {
        if (!item.done || item.error !== undefined) break;
        if (item.text && !item.taken) words.push(item.text);
        item.taken = true;
      }
      return words.join(' ');
    },
    dispose() {
      dead = true;
      jobs = [];
      items.clear();
      [...cancels].forEach(end => end());
      wake();
    },
  };
}

/**
 * One dictation, from the microphone until stop(). `levels` is the rolling loudness the waveform draws. `onEnd` is called
 * when it ends by itself (the time limit, or the microphone was unplugged) so the panel can stop and send what it has.
 */
export class Dictation {
  readonly levels: number[] = [];
  #stream: MediaStream;
  #context: AudioContext;
  #segmenter: ReturnType<typeof createSegmenter>;
  #queue: ReturnType<typeof createQueue>;
  #stopped = false;
  #onEnd: () => void;
  #transcribe: (wav: Uint8Array) => Promise<string>;
  #heard: Float32Array[] = [];
  #pieces = 0;
  #taken = false;

  private constructor(stream: MediaStream, context: AudioContext, queue: ReturnType<typeof createQueue>, transcribe: (wav: Uint8Array) => Promise<string>, onEnd: () => void) {
    this.#transcribe = transcribe;
    this.#stream = stream;
    this.#context = context;
    this.#queue = queue;
    this.#onEnd = onEnd;
    this.#segmenter = createSegmenter(context.sampleRate, segment => {
      this.#pieces++;
      queue.add(segment);
    });
  }

  /** Starts listening, or says why it cannot. */
  static async start(transcribe: (wav: Uint8Array) => Promise<string>, onEnd: () => void): Promise<Dictation | RecordError> {
    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 } },
        });
      } catch (error) {
        const name = (error as Error).name;
        if (name !== 'OverconstrainedError' && name !== 'TypeError') throw error;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch (error) {
      const name = (error as Error).name;
      if (name === 'NotAllowedError' || name === 'SecurityError') return 'not-allowed';
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-microphone';
      return 'error';
    }
    const context = new AudioContext({ latencyHint: 'interactive' });
    try {
      await context.resume();
      await context.audioWorklet.addModule(chrome.runtime.getURL(WORKLET_PATH));
      const dictation = new Dictation(stream, context, createQueue(transcribe), transcribe, onEnd);
      await dictation.#begin();
      return dictation;
    } catch {
      stream.getTracks().forEach(track => track.stop());
      void context.close().catch(() => undefined);
      return 'error';
    }
  }

  #begin(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let first = true;
      const timer = setTimeout(() => reject(new Error('The microphone did not start.')), 5000);
      const node = new AudioWorkletNode(this.#context, 'xroga-voice-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (this.#stopped || !(data instanceof Float32Array)) return;
        if (first) {
          first = false;
          clearTimeout(timer);
          resolve();
        }
        this.levels.push(voiceLevel(data));
        if (this.levels.length > WAVE_HISTORY) this.levels.splice(0, this.levels.length - WAVE_HISTORY);
        this.#segmenter.push(data);
        if (this.#segmenter.seconds <= WHOLE_SECONDS) this.#heard.push(data.slice());
        if (this.#segmenter.seconds >= MAX_DICTATION_SECONDS) this.#onEnd();
      };
      const mute = this.#context.createGain();
      mute.gain.value = 0;
      this.#context.createMediaStreamSource(this.#stream).connect(node);
      node.connect(mute);
      mute.connect(this.#context.destination);
      const interrupted = () => {
        if (!this.#stopped) this.#onEnd();
      };
      this.#stream.getAudioTracks()[0]?.addEventListener('ended', interrupted);
    });
  }

  #release(): void {
    this.#stopped = true;
    this.#stream.getTracks().forEach(track => track.stop());
    void this.#context.close().catch(() => undefined);
  }

  /** Stops listening and returns everything that was said, in order. Throws when a part could not be transcribed. */
  async stop(): Promise<string> {
    if (!this.#stopped) {
      this.#release();
      this.#segmenter.flush();
    }
    // Both are asked at once: the pieces (mostly written already) and, for a short recording, the whole.
    const whole = this.#whole();
    await this.#queue.settle();
    const { text, error } = this.#queue.result();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const better = error !== undefined || !text ? await whole : await Promise.race([whole, new Promise<string>(resolve => (timer = setTimeout(() => resolve(''), WHOLE_GRACE_MS)))]);
    clearTimeout(timer);
    if (better) {
      this.#queue.dispose();
      return better;
    }
    this.#queue.dispose();
    // What was understood travels with the error, so it still reaches the chat box.
    if (error !== undefined) {
      throw Object.assign(error instanceof Error ? error : new Error('A part of the recording could not be transcribed.'), { partial: text });
    }
    return text;
  }

  /** The whole of a short recording written in one go; empty when it does not apply or cannot be done. */
  async #whole(): Promise<string> {
    if (this.#taken || this.#pieces < 2 || this.#segmenter.seconds > WHOLE_SECONDS) return '';
    const all = new Float32Array(this.#heard.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const chunk of this.#heard) {
      all.set(chunk, at);
      at += chunk.length;
    }
    return (await this.#transcribe(toDictationWav(all, this.#context.sampleRate)).catch(() => '')).trim();
  }

  /** Words already understood, for the chat box while the rest is still being sent. */
  takeReady(): string {
    this.#taken = true;
    return this.#queue.takeReady();
  }

  /** Stops and drops everything. */
  cancel(): void {
    this.#release();
    this.#queue.dispose();
  }
}
