// How long each model usually takes to its first word, remembered from task to task. A hung connection is told from a slow model by what is usual for that model;
// a task that had to learn this from its own first turns waited a minute and a half on a hang at its very first step (live check, 2026-12-25).
const KEPT = 20;
const KEY = 'xroga_first_waits_v1';
const waits = new Map<string, number[]>();
let loaded: Promise<void> | undefined;

const area = () => (typeof chrome === 'undefined' ? undefined : chrome.storage?.session);

/** Reads what was remembered before Chrome last put the extension to sleep. Nothing waits on a storage error. */
export function loadFirstWaits(): Promise<void> {
  loaded ??= (async () => {
    const kept = (await area()?.get(KEY).catch(() => undefined))?.[KEY] as Record<string, unknown> | undefined;
    for (const [model, list] of Object.entries(kept ?? {})) {
      if (!waits.has(model) && Array.isArray(list)) waits.set(model, list.filter((x): x is number => typeof x === 'number' && x >= 0).slice(-KEPT));
    }
  })().catch(() => undefined);
  return loaded;
}

export const firstWaits = (model: string): number[] => waits.get(model) ?? [];

export function noteFirstWait(model: string, ms: number): void {
  waits.set(model, [...firstWaits(model), ms].slice(-KEPT));
  void area()?.set({ [KEY]: Object.fromEntries(waits) }).catch(() => undefined);
}
