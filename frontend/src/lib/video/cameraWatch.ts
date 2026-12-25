/** Watches a live camera or a shared window on this page and says when something wanted appears. Pictures never leave the device. */
import { askLocal } from '@/lib/local/ai';
import { canvasOf, drawing } from './decoder';
import type { MadeCard } from './made';
import type { Region } from './requests';

export type CameraPlan = NonNullable<MadeCard['camera']>;
export interface CameraEvent { at: Date; what: string; still: Blob; clip?: Blob }
type Seen = { name: string; region: Region };

const GROUPS: Record<string, string[]> = { vehicle: ['car', 'truck', 'bus', 'motorcycle', 'motorbike', 'bicycle', 'train', 'boat'], animal: ['dog', 'cat', 'bird', 'horse', 'cow', 'sheep', 'bear', 'elephant', 'zebra', 'giraffe'], person: ['person'], people: ['person'], pet: ['dog', 'cat', 'bird'] };
export const wantsMovement = (want: readonly string[]) => want.some(one => /^(?:movement|motion|anything|any)$/.test(one));
/** The everyday things meant by what was asked for. */
export const kindsOf = (want: readonly string[]) => new Set(want.flatMap(one => { const name = one.replace(/s$/, ''); return GROUPS[one] ?? GROUPS[name] ?? [one, name]; }));
/** Where a thing stands: the middle of its lower edge. */
export const footOf = ([x, y, w, h]: Region): [number, number] => [x + w / 2, y + h * 0.95];
export const within = ([x, y]: readonly [number, number], [ax, ay, aw, ah]: Region) => x >= ax && y >= ay && x <= ax + aw && y <= ay + ah;
const side = ([x, y]: readonly [number, number], [x1, y1, x2, y2]: readonly number[]) => Math.sign((x2! - x1!) * (y - y1!) - (y2! - y1!) * (x - x1!));
/** Whether the way from one place to the next crosses a line between its two ends. */
export function crosses(from: readonly [number, number], to: readonly [number, number], line: readonly number[]): boolean {
  if (side(from, line) === side(to, line)) return false;
  const [x1, y1, x2, y2] = line as [number, number, number, number], way = [from[0], from[1], to[0], to[1]];
  return side([x1, y1], way) !== side([x2, y2], way);
}
/** Share of the picture that differs from the learned scene, inside the areas; the scene is learned slowly along the way. */
export function changed(scene: Float32Array, now: ArrayLike<number>, width: number, areas?: ReadonlyArray<{ region: Region }>): number {
  const height = scene.length / width; let count = 0, all = 0, mean = 0;
  for (let i = 0; i < scene.length; i += 1) mean += (now[i]! - scene[i]!) / scene.length;
  for (let i = 0; i < scene.length; i += 1) {
    const inside = !areas?.length || areas.some(({ region }) => within([(i % width + 0.5) / width, (Math.floor(i / width) + 0.5) / height], region));
    // Light that changes everywhere, such as a cloud, is not movement.
    if (inside) { all += 1; if (Math.abs(now[i]! - scene[i]! - mean) > 18) count += 1; }
    scene[i] = scene[i]! + (now[i]! - scene[i]!) * 0.06;
  }
  return all ? count / all : 0;
}
/** What of the things seen is worth telling, given where they were a moment ago. */
export function worthTelling(plan: Pick<CameraPlan, 'want' | 'areas' | 'lines'>, seen: readonly Seen[], before: readonly Seen[]): string | undefined {
  const kinds = kindsOf(plan.want), wanted = seen.filter(one => kinds.has(one.name));
  for (const one of wanted) {
    const foot = footOf(one.region);
    if (plan.lines?.length) {
      const last = before.filter(other => other.name === one.name).map(other => footOf(other.region)).sort((a, b) => Math.hypot(a[0] - foot[0], a[1] - foot[1]) - Math.hypot(b[0] - foot[0], b[1] - foot[1]))[0];
      const line = last && Math.hypot(last[0] - foot[0], last[1] - foot[1]) < 0.35 && plan.lines.find(entry => crosses(last, foot, entry.line));
      if (line) return `${one.name} crossed ${line.name}`;
    }
    const area = plan.areas?.find(entry => within(foot, entry.region));
    if (area) return `${one.name} in ${area.name}`;
  }
  if (plan.lines?.length || plan.areas?.length || !wanted.length) return;
  const count = new Map<string, number>(); for (const one of wanted) count.set(one.name, (count.get(one.name) ?? 0) + 1);
  return [...count].map(([name, many]) => many > 1 ? `${many} × ${name}` : name).join(', ');
}

/** A clock that keeps its pace while another tab is in front. */
function pace(every: number, tick: () => void): () => void {
  const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${every})`], { type: 'text/javascript' })), worker = new Worker(url);
  worker.onmessage = tick;
  return () => { worker.terminate(); URL.revokeObjectURL(url); };
}
/** Someone who stays is told once; after this long a new event is told again. */
const QUIET = 15_000;

export async function watchCamera(plan: CameraPlan, video: HTMLVideoElement, tell: { onEvent(event: CameraEvent): void; onClip(event: CameraEvent): void; onState(text: string): void; onEnd(why?: string): void }): Promise<() => void> {
  const stream = plan.source === 'screen'
    ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 10 } }, audio: false })
    : await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  let ended = false, busy = false, last = 0, before: Seen[] = [], still = 0, halt = () => {}, lock: { release(): Promise<void> } | undefined;
  const stopper = new AbortController(), recorders = new Set<MediaRecorder>();
  const stop = (why?: string) => { if (ended) return; ended = true; halt(); stopper.abort(); for (const one of recorders) if (one.state !== 'inactive') one.stop(); stream.getTracks().forEach(track => track.stop()); video.srcObject = null; void lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', awake); tell.onEnd(why); };
  const awake = () => { if (document.visibilityState === 'visible' && !ended) void (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then(one => { if (ended) void one.release(); else lock = one; }).catch(() => {}); };
  try {
    video.srcObject = stream; video.muted = true; await video.play();
    const movement = wantsMovement(plan.want), W = 96, tiny = canvasOf(W, W * (video.videoHeight || 9) / (video.videoWidth || 16)), pen = drawing(tiny, true);
    if (!movement) { tell.onState('Opening the model…'); const blank = canvasOf(64, 64); drawing(blank, true).fillRect(0, 0, 64, 64); await askLocal('objects', { image: drawing(blank, true).getImageData(0, 0, 64, 64) }, { signal: stopper.signal, onProgress: tell.onState }); }
    if (ended) return stop;
    let scene: Float32Array | undefined, warm = 0;
    const alarm = async (what: string, picture: HTMLCanvasElement, at: number) => {
      last = at;
      const blob = await new Promise<Blob | null>(done => { picture.toBlob(done, 'image/jpeg', 0.85); });
      if (!blob || ended) return;
      const event: CameraEvent = { at: new Date(at), what, still: blob }; tell.onEvent(event);
      if (typeof MediaRecorder === 'undefined') return;
      try {
        const recorder = new MediaRecorder(stream, { videoBitsPerSecond: 1_500_000 }), parts: Blob[] = [];
        recorders.add(recorder); recorder.ondataavailable = one => { if (one.data.size) parts.push(one.data); };
        recorder.onstop = () => { recorders.delete(recorder); if (parts.length) { event.clip = new Blob(parts, { type: recorder.mimeType.split(';')[0]! }); tell.onClip(event); } };
        recorder.start(); setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 10_000);
      } catch { /* A browser that cannot record still gives the still. */ }
    };
    const told = async (what: string | undefined, picture: HTMLCanvasElement, at: number) => {
      tell.onState(what ? `Now: ${what}` : 'Watching: something moves');
      if (what && at - last > QUIET) await alarm(what, picture, at); else if (what) last = Math.max(last, at - QUIET / 2);
    };
    // Looking closely can take seconds on a weak computer. What happens meanwhile is kept and looked at in order, so nobody slips past between two looks.
    let kept: Array<{ picture: HTMLCanvasElement; at: number }> = [];
    const judge = async () => {
      if (busy || movement) return;
      busy = true;
      try {
        for (let next = kept.shift(); next && !ended; next = kept.shift()) {
          const { picture, at } = next, draw = drawing(picture, true);
          const seen = await askLocal('objects', { image: draw.getImageData(0, 0, picture.width, picture.height) }, { signal: stopper.signal, onProgress: text => { if (/^Waiting/.test(text)) tell.onState('Something moves, but this device is busy with other Xroga work; it is looked at next'); } });
          const what = worthTelling(plan, seen, before); before = seen;
          draw.lineWidth = 3; draw.strokeStyle = '#ffd60a'; const kinds = kindsOf(plan.want);
          for (const { name, region: [x, y, w, h] } of seen) if (kinds.has(name)) draw.strokeRect(x * picture.width, y * picture.height, w * picture.width, h * picture.height);
          await told(what, picture, at);
        }
      } catch (error) { if (!ended) stop(error instanceof Error ? error.message : 'Watching stopped.'); } finally { busy = false; }
    };
    const look = () => {
      if (ended || !video.videoWidth) return;
      try {
        pen.drawImage(video, 0, 0, tiny.width, tiny.height);
        const { data } = pen.getImageData(0, 0, tiny.width, tiny.height), grey = new Float32Array(data.length / 4); for (let i = 0; i < grey.length; i += 1) grey[i] = data[i * 4]! * 0.299 + data[i * 4 + 1]! * 0.587 + data[i * 4 + 2]! * 0.114;
        if (!scene || scene.length !== grey.length) { scene = grey; warm = 0; }
        const share = changed(scene, grey, tiny.width, plan.lines?.length ? undefined : plan.areas); warm += 1;
        if (warm < 6 && movement) { tell.onState('Learning the scene…'); return; }
        // Without movement the larger model rests; somebody who was there at the start is looked for once.
        const moving = warm >= 6 && share > 0.006;
        if (moving) still = 0; else if ((still += 1) > 6 && !busy) { tell.onState('Watching: all quiet'); before = []; }
        if (!moving && warm !== 1) return;
        const scale = Math.min(1, 960 / video.videoWidth), picture = canvasOf(video.videoWidth * scale, video.videoHeight * scale); drawing(picture, true).drawImage(video, 0, 0, picture.width, picture.height);
        const at = Date.now();
        if (movement) { void told('movement', picture, at); return; }
        kept.push({ picture, at });
        // Never more than a few pictures in memory: when it gets full, every second one goes.
        if (kept.length > 8) kept = kept.filter((_one, i) => i % 2 === 0 || i === kept.length - 1);
        void judge();
      } catch (error) { stop(error instanceof Error ? error.message : 'Watching stopped.'); }
    };
    halt = pace(500, look);
    stream.getVideoTracks()[0]!.addEventListener('ended', () => stop('The camera or the shared window was closed.'), { once: true });
    awake(); document.addEventListener('visibilitychange', awake);
    return () => stop();
  } catch (error) { stop(); throw error; }
}
