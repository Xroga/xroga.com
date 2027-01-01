import { encodeVoicePcm } from './voicePcm';
import type { VoiceSegment } from './voiceSegmenter';

/** Bounded, ordered upload queue for dictation segments. Segment audio is kept
 * only until its transcript is verified. A failed segment is retained for a
 * user-initiated retry; it is never skipped, so a transcript is only reported
 * complete when every spoken segment has text.
 */
export const SILENCE_MEAN_SQUARE = 2.5e-7;
export const MIN_SEGMENT_SECONDS = 0.25;
export const MAX_CONCURRENT_UPLOADS = 2;
/** Most unsent audio held in memory (about 80 MB), so speech keeps being recorded through a long connection
 * drop. It counts seconds, not pieces: short pieces must not stop a recording while the voice server starts. */
export const MAX_RETAINED_SECONDS = 30 * 60;
export const MAX_RECORDING_SECONDS = 3 * 60 * 60;
/** Longest Stop waits for the second pass that writes a mixed recording in one script. */
export const UNIFY_WAIT_MS = 1200;
/** Waits before a segment is sent again after a passing failure. */
export const TRANSIENT_RETRY_DELAYS_MS = [800, 2500] as const;

type State = 'queued' | 'sending' | 'done' | 'failed' | 'silent';
interface Item { taken?: boolean; state: State; wav?: Blob; text?: string; error?: unknown; seconds: number; ms?: number; language?: string; spare?: Blob }
export interface HeardSpeech { text: string; language?: string }
/** `script` names the language to write in; it is only passed when a piece is sent a second time. */
export type TranscribeSegment = (wav: Blob, signal: AbortSignal, script?: string) => Promise<string | HeardSpeech>;
/** Spoken Urdu and Hindi sound alike and are told apart piece by piece, so one recording can come out
 * in two scripts. The pieces in the less used script are written again in the other one. */
const SHARED_SPEECH: readonly string[] = ['ur', 'hi'];
/** Letters of each writing; one reply can itself switch from one to the other part way through. */
const DEVANAGARI = /[\u0900-\u0963\u0970-\u097F]/g, ARABIC = /[\u0620-\u064A\u0671-\u06D3]/g;
const letters = (text: string, writing: RegExp) => text.match(writing)?.length ?? 0;
const mixedWriting = (text: string) => letters(text, DEVANAGARI) > 0 && letters(text, ARABIC) > 0;
/** Longest Stop waits when a piece itself is in two scripts: writing it again takes as long as the first time. */
export const MIXED_WAIT_MS = 6000;
/** A short piece can be mistaken for a language nobody in the recording speaks. It is written again in
 * the recording's script only when it is the sole piece in that language, brief, and far outweighed by
 * Urdu or Hindi; a language heard twice, a long passage and English are always left as heard. */
export const STRAY_MAX_SECONDS = 8;
/** Most audio kept for such a second pass (about 13 MB). */
export const MAX_SPARE_SECONDS = 300;

const status = (error: unknown) => (error as { status?: unknown } | null)?.status;
const code = (error: unknown) => (error as { data?: { code?: unknown } } | null)?.data?.code;
/** Errors that make every further upload pointless until the user acts. */
export function isBlockingVoiceError(error: unknown): boolean {
  return status(error) === 401 || code(error) === 'VOICE_QUOTA_EXHAUSTED' || code(error) === 'VOICE_SESSION_CHANGED';
}

/** A dropped connection, a busy server or a provider that is briefly unavailable. Security,
 * sign-in, quota, cancellation and unverified results are never sent again automatically. */
export function isTransientVoiceError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (status(error) === 429) return code(error) !== 'VOICE_QUOTA_EXHAUSTED';
  if (status(error) === 502 || status(error) === 504) return true;
  return status(error) === 503 && code(error) === 'VOICE_PROVIDER_UNAVAILABLE';
}

const pause = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

export function createDictationPipeline(options: {
  transcribe: TranscribeSegment;
  signal: AbortSignal;
  onChange?: () => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}) {
  const items = new Map<number, Item>();
  const now = options.now ?? (() => performance.now());
  let active = 0, halted: unknown, disposed = false, waiting: Array<() => void> = [];
  const retained = () => [...items.values()].reduce((seconds, item) => item.wav ? seconds + item.seconds : seconds, 0);
  const idle = () => active === 0 && (halted !== undefined || ![...items.values()].some(item => item.state === 'queued'));
  const wake = () => {
    if (!idle()) return;
    const release = waiting;
    waiting = [];
    release.forEach(done => done());
  };
  const startSegment = (item: Item) => {
    item.state = 'sending';
    active++;
    const started = now();
    const wait = options.wait ?? pause;
    const transcribeWithRetry = async (): Promise<string | HeardSpeech> => {
      for (let attempt = 0; ; attempt++) {
        try { return await options.transcribe(item.wav!, options.signal); } catch (error) {
          // The server found no speech in this piece: it is quiet audio, not a failed recording.
          if (code(error) === 'VOICE_NO_SPEECH') return '';
          if (attempt >= TRANSIENT_RETRY_DELAYS_MS.length || !isTransientVoiceError(error)) throw error;
          await wait(TRANSIENT_RETRY_DELAYS_MS[attempt]);
          if (disposed || halted !== undefined || options.signal.aborted || !item.wav) throw error;
        }
      }
    };
    transcribeWithRetry().then(reply => {
      const heard = typeof reply === 'string' ? {text: reply} : reply;
      item.text = heard.text.trim();
      item.language = heard.language;
      const spare = [...items.values()].reduce((seconds, other) => other.spare ? seconds + other.seconds : seconds, 0);
      const mayRepeat = SHARED_SPEECH.includes(item.language ?? '') || !!item.language && item.language !== 'en' && item.seconds <= STRAY_MAX_SECONDS;
      if (item.text && mayRepeat && spare + item.seconds <= MAX_SPARE_SECONDS) item.spare = item.wav;
      item.state = 'done';
      item.wav = undefined;
      item.error = undefined;
    }, error => {
      item.state = 'failed';
      item.error = error;
      if (isBlockingVoiceError(error)) halted = error;
    }).finally(() => {
      item.ms = now() - started;
      active--;
      pump();
      options.onChange?.();
      wake();
    });
  };
  const pump = () => {
    if (halted !== undefined || options.signal.aborted) return;
    for (const item of items.values()) {
      if (active >= MAX_CONCURRENT_UPLOADS) break;
      if (item.state === 'queued') startSegment(item);
    }
  };
  /** Writes the recording in one script. A failed second pass keeps the first transcript. */
  const unify = async () => {
    const stopped = () => disposed || halted !== undefined || options.signal.aborted;
    const heard = [...items.entries()].sort((a, b) => a[0] - b[0]).map(([, item]) => item).filter(item => item.state === 'done' && item.text);
    const shared = heard.filter(item => SHARED_SPEECH.includes(item.language ?? ''));
    if (stopped() || !shared.length) return;
    const written = (language: string) => shared.reduce((length, item) => item.language === language ? length + item.text!.length : length, 0);
    const first = shared[0].language!, second = shared.find(item => item.language !== first)?.language;
    const all = shared.map(item => item.text!).join(' ');
    // With a piece in two scripts the pieces' labels say little, so the letters are counted.
    const script = shared.some(item => mixedWriting(item.text!)) ? letters(all, ARABIC) > letters(all, DEVANAGARI) ? 'ur' : 'hi'
      : second && written(second) > written(first) ? second : first;
    const sharedLength = shared.reduce((length, item) => length + item.text!.length, 0);
    const stray = (item: Item) => /^[a-z]{2,3}$/.test(item.language ?? '') && item.language !== 'en' && !SHARED_SPEECH.includes(item.language!)
      && item.seconds <= STRAY_MAX_SECONDS && heard.filter(other => other.language === item.language).length === 1 && sharedLength > 2 * item.text!.length;
    const others = heard.filter(item => item.spare && (SHARED_SPEECH.includes(item.language ?? '') ? item.language !== script || mixedWriting(item.text!) : stray(item)));
    const again = async () => {
      for (let item = others.shift(); item && !stopped(); item = others.shift()) {
        const wav = item.spare!;
        item.spare = undefined;
        try {
          const reply = await options.transcribe(wav, options.signal, script);
          const text = (typeof reply === 'string' ? reply : reply.text).trim();
          if (text && !stopped()) { item.text = text; item.language = script; }
        } catch { /* The first transcript stays. */ }
      }
    };
    await Promise.all(Array.from({length: MAX_CONCURRENT_UPLOADS}, again));
  };
  let unifying: Promise<void> | undefined;
  const uploaded = (): Promise<void> => idle() ? Promise.resolve() : new Promise(resolve => { waiting.push(resolve); });
  return {
    add(segment: VoiceSegment) {
      if (disposed || options.signal.aborted) { segment.samples.fill(0); return; }
      const seconds = segment.samples.length / segment.rate;
      let energy = 0;
      for (const value of segment.samples) energy += value * value;
      if (seconds < MIN_SEGMENT_SECONDS || energy / segment.samples.length < SILENCE_MEAN_SQUARE) {
        items.set(segment.seq, { state: 'silent', seconds });
        segment.samples.fill(0);
        options.onChange?.();
        return;
      }
      const pcm = encodeVoicePcm(segment.rate, [segment.samples]);
      segment.samples.fill(0);
      items.set(segment.seq, { state: 'queued', wav: new Blob([new Uint8Array(pcm)], { type: 'audio/wav' }), seconds });
      pcm.fill(0);
      pump();
      options.onChange?.();
    },
    /** True when audio is piling up faster than it can be transcribed. */
    get overloaded() { return retained() > MAX_RETAINED_SECONDS; },
    /** Resolves when every piece has been answered and the recording reads in one script. */
    async settle(): Promise<void> {
      await uploaded();
      unifying ??= unify().finally(() => { unifying = undefined; });
      // The words are already here. The tidy-up gets a moment, never a long wait.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([unifying, new Promise<void>(resolve => { timer = setTimeout(resolve, [...items.values()].some(item => mixedWriting(item.text ?? '')) ? MIXED_WAIT_MS : UNIFY_WAIT_MS); })]);
      clearTimeout(timer);
    },
    retry(): Promise<void> {
      halted = undefined;
      for (const item of items.values()) if (item.state === 'failed') { item.state = 'queued'; item.error = undefined; }
      pump();
      return this.settle();
    },
    result() {
      const ordered = [...items.entries()].sort((a, b) => a[0] - b[0]).map(([, item]) => item);
      const unfinished = ordered.filter(item => item.state === 'failed' || item.state === 'queued');
      return {
        text: ordered.filter(item => item.state === 'done' && item.text && !item.taken).map(item => item.text).join(' '),
        complete: unfinished.length === 0,
        unfinished: unfinished.length,
        hadSpeechSegments: ordered.some(item => item.state !== 'silent'),
        error: unfinished.find(item => item.error !== undefined)?.error ?? halted,
        segmentMs: ordered.flatMap(item => item.ms === undefined ? [] : [item.ms]),
      };
    },
    /** The finished words from the start up to the first piece still waiting, handed out once, so a failure
     * never holds back what was already understood. `result().text` then holds only the rest. */
    takeReady(): string {
      const words: string[] = [];
      for (const [, item] of [...items.entries()].sort((a, b) => a[0] - b[0])) {
        if (item.state === 'failed' || item.state === 'queued' || item.state === 'sending') break;
        if (item.state === 'done' && item.text && !item.taken) { item.taken = true; words.push(item.text); }
      }
      return words.join(' ');
    },
    dispose() {
      disposed = true;
      halted = new Error('disposed');
      for (const item of items.values()) item.wav = item.spare = undefined;
      items.clear();
      wake();
    },
  };
}
export type DictationPipeline = ReturnType<typeof createDictationPipeline>;
