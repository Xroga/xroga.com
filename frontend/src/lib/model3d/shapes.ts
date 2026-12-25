/** Models of the chat: made beside the page, once for each plan, from the plan and the files the person attached. */
import type { ShownModel } from './seen';
import type { ShapeAsk } from './shapeWork';

/** Attached files a plan may name. They stay in this browser tab and are never sent for this. */
const files = new Map<string, File>();
export function keepForShapes(file: File): void {
  files.delete(file.name); files.set(file.name, file);
  if (files.size > 40) files.delete(files.keys().next().value!);
}

const made = new Map<string, Promise<ShownModel>>();
export function shapeFor(text: string, detail?: number): Promise<ShownModel> {
  const own = [...files].filter(([name]) => text.includes(JSON.stringify(name).slice(1, -1))), key = `${detail ?? 1}|${own.map(([name, file]) => `${name}:${file.size}:${file.lastModified}`).join('|')}|${text}`;
  let model = made.get(key);
  if (!model) {
    model = make({ text, files: own.map(([name, file]) => ({ name, file })), detail });
    made.set(key, model);
    // What could not be made is tried again when it is asked for again.
    model.catch(() => made.delete(key));
    if (made.size > 8) made.delete(made.keys().next().value!);
  }
  return model;
}

async function make(ask: ShapeAsk): Promise<ShownModel> {
  const here = async () => (await import('./shapeWork')).shapeFrom(ask, async () => { throw new Error('its compressed shapes cannot be unpacked in this browser'); });
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return here();
  let worker: Worker;
  try { worker = new Worker(new URL('./shapeWorker.ts', import.meta.url)); } catch { return here(); }
  try {
    return await new Promise<ShownModel>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ model?: ShownModel; problem?: string }>) => (event.data.model ? resolve(event.data.model) : reject(new Error(event.data.problem)));
      worker.onerror = () => { here().then(resolve, reject); };
      worker.postMessage(ask);
    });
  } finally { worker.terminate(); }
}

/** Whether the text is a whole plan already, or still being written. */
export function planIn(text: string): (Record<string, unknown> & { name?: unknown; film?: unknown; background?: unknown }) | undefined {
  try { const plan = JSON.parse(text) as Record<string, unknown>; return plan && typeof plan === 'object' && (Array.isArray(plan.parts) || typeof plan.file === 'string') ? plan : undefined; } catch { return undefined; }
}
