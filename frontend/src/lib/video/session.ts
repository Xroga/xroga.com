/**
 * The videos of this browser tab: a small queue with per-video status, stop, retry and reuse.
 * Nothing is written to a server or to disk; closing the tab forgets everything.
 */
import { videoLimits } from './limits';
import type { VideoIndex } from './engine';
import type { SpeechSegment } from './speech';

export type VideoStatus = 'queued' | 'reading' | 'ready' | 'failed' | 'stopped';
export interface VideoEntry {
  /** Short name the assistant uses, such as V1. */
  id: string;
  key: string;
  file: File;
  status: VideoStatus;
  progress: number;
  index?: VideoIndex;
  speech?: { segments: SpeechSegment[]; note?: string };
  error?: string;
  /** Made here from other videos. It is looked at only when a later message is about it. */
  made?: boolean;
}
export type Indexer = (file: File, options: { signal: AbortSignal; batch: boolean; onProgress: (part: number) => void }) => Promise<VideoIndex>;

/** The same file attached twice is read once. */
export async function videoKey(file: File): Promise<string> {
  const edge = 64 * 1024;
  const parts = await new Blob([`${file.size}:`, file.slice(0, edge), file.slice(Math.max(0, file.size - edge))]).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', parts));
  return Array.from(digest.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createVideoSession(indexer: Indexer, concurrency = videoLimits.concurrency) {
  let entries: readonly VideoEntry[] = [], counter = 0, running = 0, batch = false;
  const listeners = new Set<() => void>(), stops = new Map<string, AbortController>(), waiting: string[] = [];
  const find = (id: string) => entries.find(entry => entry.id === id);
  const change = (id: string, patch: Partial<VideoEntry>) => {
    entries = entries.map(entry => entry.id === id ? { ...entry, ...patch } : entry);
    listeners.forEach(listener => listener());
  };
  const pump = () => {
    while (running < concurrency && waiting.length) {
      const id = waiting.shift()!, entry = find(id);
      if (!entry || entry.status !== 'queued') continue;
      const controller = new AbortController();
      stops.set(id, controller);
      running += 1;
      change(id, { status: 'reading', progress: 0, error: undefined });
      const current = () => stops.get(id) === controller;
      indexer(entry.file, { signal: controller.signal, batch, onProgress: progress => { if (current()) change(id, { progress }); } })
        .then(index => { if (current() && !controller.signal.aborted) change(id, { status: 'ready', progress: 1, index }); })
        .catch((error: unknown) => {
          if (current() && !controller.signal.aborted) change(id, { status: 'failed', error: error instanceof Error ? error.message : 'This video could not be read.' });
        })
        .finally(() => { running -= 1; if (current()) stops.delete(id); pump(); });
    }
  };
  const queue = (id: string) => { change(id, { status: 'queued', progress: 0, error: undefined }); waiting.push(id); pump(); };
  return {
    entries: () => entries,
    find,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async add(files: readonly File[], many = files.length > 5): Promise<VideoEntry[]> {
      batch = many;
      const added: VideoEntry[] = [];
      for (const file of files) {
        const key = await videoKey(file);
        let entry = entries.find(existing => existing.key === key);
        if (!entry) {
          entry = { id: `V${++counter}`, key, file, status: 'queued', progress: 0 };
          entries = [...entries, entry];
          queue(entry.id);
        } else if (entry.status === 'failed' || entry.status === 'stopped') queue(entry.id);
        added.push(find(entry.id)!);
      }
      return added;
    },
    /** Gives a file made here its own id, without reading it yet. */
    keep(file: File): string {
      const id = `V${++counter}`;
      entries = [...entries, { id, key: `made:${id}`, file, status: 'stopped', progress: 0, made: true }];
      listeners.forEach(listener => listener());
      return id;
    },
    /** A file made on an earlier visit comes back under the id the conversation knows it by. */
    restore(id: string, file: File) {
      this.reserve(id);
      if (find(id)) return;
      entries = [...entries, { id, key: `made:${id}`, file, status: 'stopped', progress: 0, made: true }];
      listeners.forEach(listener => listener());
    },
    /** An id of an earlier visit is not given to another file. */
    reserve(id: string) { counter = Math.max(counter, Number(id.slice(1)) || 0); },
    retry(id: string) { const entry = find(id); if (entry && (entry.status === 'failed' || entry.status === 'stopped')) queue(id); },
    stop(id: string) {
      const entry = find(id);
      if (!entry || entry.status === 'ready' || entry.status === 'failed') return;
      stops.get(id)?.abort();
      change(id, { status: 'stopped' });
    },
    keepSpeech(id: string, speech: VideoEntry['speech']) { change(id, { speech }); },
    clear() { stops.forEach(controller => controller.abort()); stops.clear(); waiting.length = 0; entries = []; listeners.forEach(listener => listener()); },
  };
}

export type VideoSession = ReturnType<typeof createVideoSession>;
