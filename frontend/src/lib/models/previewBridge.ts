/**
 * A built game runs in a sealed frame with no storage of its own, so it asks the Workspace for a model by words. The
 * Workspace finds it, keeps it on this computer and hands the bytes back. The frame never names an address.
 */
import { findModelFile, type Deps } from './vault';

export interface ModelAsk { xrogaModel: number; words: string; detail?: 'full' | 'light'; still?: boolean }

/** A request a sealed preview may make: a number to answer to and a few words. */
export function modelAsk(origin: string, data: unknown): ModelAsk | undefined {
  const ask = data as Partial<ModelAsk> | null;
  if (origin !== 'null' || !ask || !Number.isInteger(ask.xrogaModel) || typeof ask.words !== 'string') return;
  const words = ask.words.trim();
  if (!words || words.length > 80) return;
  return { xrogaModel: ask.xrogaModel!, words, detail: ask.detail === 'light' ? 'light' : 'full', still: ask.still === true };
}

/** One frame's requests are bounded: a loop in a generated game must not pull the whole catalogue. */
export const MOST_ASKS = 40;

export function modelAnswerer(deps: Deps = {}) {
  const asked = new WeakMap<object, number>();
  return async (event: Pick<MessageEvent, 'origin' | 'data' | 'source'>): Promise<void> => {
    const ask = modelAsk(event.origin, event.data);
    const frame = event.source as Window | null;
    if (!ask || !frame) return;
    const answer = (message: Record<string, unknown>, give: Transferable[] = []) => frame.postMessage({ xrogaModelReply: ask.xrogaModel, ...message }, '*', give);
    const count = (asked.get(frame) ?? 0) + 1;
    asked.set(frame, count);
    if (count > MOST_ASKS) return answer({ ok: false, why: 'too many models asked for' });
    try {
      const found = await findModelFile(ask, deps);
      if (!found.ok) return answer({ ok: false, why: found.why });
      const { choice } = found;
      // Each answer gets its own copy: transferring would otherwise empty a buffer two askers share.
      const bytes = found.bytes.slice(0);
      answer({ ok: true, bytes, name: choice.name, source: choice.source, licence: choice.licence, credit: choice.credit, metres: choice.metres, animations: choice.animations }, [bytes]);
    } catch {
      answer({ ok: false, why: 'the model could not be fetched' });
    }
  };
}
