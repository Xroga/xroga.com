/**
 * Asks the model runner in `public/local-ai/worker.js` for work. It runs on the person's own device: files stay here and
 * only model files are downloaded, once. Nothing is loaded until a request needs it, and a large download is agreed to first.
 */
export interface Picture { width: number; height: number; data: Uint8ClampedArray }
export type Area = [x: number, y: number, width: number, height: number];
export interface SpokenLine { start: number; end: number; text: string }
export interface Found { name: string; sure: number; region: Area }
export interface LocalTasks {
  /** The parts of a page of a document: its tables, the structure of one table, all kinds of part, and a formula as LaTeX. */
  tables: { input: { image: Picture; sure?: number }; output: Found[] };
  cells: { input: { image: Picture; sure?: number }; output: Found[] };
  layout: { input: { image: Picture; sure?: number }; output: Found[] };
  formula: { input: { image: Picture; most?: number }; output: { latex: string; sure: number; whole: boolean } };
  picture: { input: { prompt: string; width: number; height: number; seed?: number; steps?: number; image?: Picture; strength?: number; /** Drawn before a stop; only the last step is left. */ drawn?: Float32Array; /** Uses little memory at a time. */ light?: boolean }; output: Picture };
  enlarge: { input: { image: Picture }; output: Picture };
  fill: { input: { image: Picture; mask: Uint8Array }; output: Picture };
  matte: { input: { image: Picture }; output: Uint8ClampedArray };
  pick: { input: { image: Picture; box: Area }; output: { mask: Uint8Array; sure: number } };
  objects: { input: { image: Picture; sure?: number }; output: Array<{ name: string; sure: number; region: Area }> };
  pose: { input: { image: Picture; /** People already found. */ boxes?: Area[] }; output: Array<{ region: Area; joints: Array<{ name: string; x: number; y: number; sure: number }> }> };
  depth: { input: { image: Picture }; output: Uint8ClampedArray };
  /** What a picture shows, once or in two halves, and what words mean, in the same 512 numbers. */
  glance: { input: { image: Picture }; output: Float32Array[] };
  phrase: { input: { texts: string[] }; output: Float32Array[] };
  /** The colour of a voice, and speech said again in that voice. */
  tone: { input: { samples: Float32Array }; output: Float32Array };
  likeVoice: { input: { samples: Float32Array; like: Float32Array }; output: { samples: Float32Array; rate: number } };
  speak: { input: { text: string; language?: string; voice?: string; speed?: number }; output: { samples: Float32Array; rate: number; lines: SpokenLine[] } };
  hear: { input: { samples: Float32Array; language?: string }; output: SpokenLine[] };
  speakers: { input: { samples: Float32Array; count?: number }; output: Array<{ start: number; end: number; who: number }> };
  stems: { input: { left: Float32Array; right: Float32Array }; output: Record<'voice' | 'drums' | 'bass' | 'other', [Float32Array, Float32Array]> };
  codes: { input: { image: Picture }; output: Array<{ text: string; format: string; region: Area }> };
  code: { input: { text: string; format?: string; strength?: 'L' | 'M' | 'Q' | 'H' }; output: { width: number; height: number; dots: Uint8Array } };
}
export type LocalTask = keyof LocalTasks;
export interface LocalDevice { gpu: boolean; half: boolean; memory: number; cores: number }
type Progress = { step: 'download'; got: number; total: number } | { step: 'open' } | { step: 'work'; part: number; text?: string } | { step: 'keep'; drawn: Float32Array };
/** The graphics chip stopped; what was done until then may be kept. */
class ChipStopped extends Error {}

let runner: Worker | undefined, counter = 0;
const waiting = new Map<number, { done(value: unknown): void; fail(error: Error): void; progress?: (one: Progress) => void }>();
function stopRunner(error: Error) {
  runner?.terminate(); runner = undefined;
  for (const one of waiting.values()) one.fail(error);
  waiting.clear();
}
function send(task: string, input: unknown, progress?: (one: Progress) => void): Promise<unknown> {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('This browser cannot run models on the device.'));
  if (!runner) {
    runner = new Worker('/local-ai/worker.js', { type: 'module' });
    runner.onmessage = ({ data }: MessageEvent<{ id: number; progress?: Progress; result?: unknown; error?: string; lost?: boolean }>) => {
      const one = waiting.get(data.id);
      if (data.progress) return one?.progress?.(data.progress);
      // Nothing on that chip answers any more, so the runner is started afresh for whatever comes next.
      if (data.lost) return stopRunner(new ChipStopped(data.error));
      waiting.delete(data.id);
      if (data.error) one?.fail(new Error(data.error)); else one?.done(data.result);
    };
    runner.onerror = () => stopRunner(new Error('The part that runs models on this device could not start.'));
  }
  const id = ++counter;
  return new Promise((done, fail) => { waiting.set(id, { done, fail, ...(progress ? { progress } : {}) }); runner!.postMessage({ id, task, input }); });
}

// ————— agreeing to a large download —————
export interface DownloadAsk { bytes: number; use: string; answer(yes: boolean): void }
let asking: DownloadAsk | undefined;
const watchers = new Set<() => void>();
const say = (next?: DownloadAsk) => { asking = next; for (const one of watchers) one(); };
export const downloadAsk = () => asking;
export const watchDownloadAsk = (one: () => void) => { watchers.add(one); return () => { watchers.delete(one); }; };
const USES: Partial<Record<LocalTask, string>> = { layout: 'find the formulas on your pages', formula: 'write formulas as LaTeX', picture: 'make pictures from a description', speak: 'read text aloud', stems: 'separate a song', fill: 'remove things from a photo', matte: 'cut out a subject', hear: 'write down speech', glance: 'find photos by what they show', phrase: 'find photos by what they show', likeVoice: 'read aloud in your own voice' };
/** Small files are simply fetched; a big one, or any on a connection the person pays for, is asked about. */
function mustAsk(bytes: number) {
  const link = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
  return bytes > (link?.saveData || link?.type === 'cellular' ? 10e6 : 250e6);
}
const DECLINED = 'The one-time model download was declined, so this was not made.';
// “Not now” holds for the rest of that piece of work (its stop signal): a build that makes six pictures asks once, not six times.
const declined = new WeakMap<AbortSignal, Set<LocalTask>>();
async function agree(bytes: number, task: LocalTask, signal?: AbortSignal) {
  if (!mustAsk(bytes)) return;
  if (signal && declined.get(signal)?.has(task)) throw new Error(DECLINED);
  if (!watchers.size) throw new Error('This needs a large one-time download, which could not be confirmed here.');
  const yes = await new Promise<boolean>(answer => {
    const stop = () => answer(false);
    signal?.addEventListener('abort', stop, { once: true });
    say({ bytes, use: USES[task] ?? 'do this', answer(value) { signal?.removeEventListener('abort', stop); answer(value); } });
  }).finally(() => say());
  signal?.throwIfAborted();
  if (!yes) {
    if (signal) declined.set(signal, (declined.get(signal) ?? new Set<LocalTask>()).add(task));
    throw new Error(DECLINED);
  }
  // Otherwise the browser may clear gigabytes away when space runs short, and they would be downloaded again.
  void navigator.storage?.persist?.().catch(() => false);
}

export const sizeInWords = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
export async function askLocal<Task extends LocalTask>(task: Task, input: LocalTasks[Task]['input'], { signal, onProgress }: { signal?: AbortSignal; onProgress?: (text: string, part?: number) => void } = {}): Promise<LocalTasks[Task]['output']> {
  signal?.throwIfAborted();
  if (task !== 'codes' && task !== 'code') {
    const kind = task === 'picture' && (input as LocalTasks['picture']['input']).image ? 'redraw' : task;
    const { bytes, device } = await send('missing', { tasks: [kind] }) as { bytes: number; device: LocalDevice };
    // Said before anything is downloaded, not after.
    if (task === 'picture' && !(device.gpu && device.half)) throw new Error('Making a picture from a description needs a graphics chip this browser can use (WebGPU with 16-bit numbers), which this device or browser does not offer. A design of shapes, words and 3D objects can be made instead.');
    if (bytes) await agree(bytes, task, signal);
  }
  const stop = () => stopRunner(new DOMException('Stopped.', 'AbortError') as Error);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    let drawn: Float32Array | undefined;
    const run = (what: LocalTasks[Task]['input']) => send(task, what, one => { if (one.step === 'keep') drawn = one.drawn; else onProgress?.(one.step === 'download' ? `Downloading the model once: ${sizeInWords(one.got)} of ${sizeInWords(one.total)}` : one.step === 'open' ? 'Opening the model' : one.text ?? 'Working', one.step === 'work' ? one.part : undefined); }) as Promise<LocalTasks[Task]['output']>;
    try { return await run(input); } catch (error) {
      if (!(error instanceof ChipStopped) || signal?.aborted) throw error;
      onProgress?.('The graphics chip stopped; carrying on in smaller pieces');
      return await run({ ...input, ...(task === 'picture' ? { light: true, ...(drawn ? { drawn } : {}) } : {}) });
    }
  } finally { signal?.removeEventListener('abort', stop); }
}
/** Removes every downloaded model from this device. */
export const forgetModels = () => send('forget', {});
