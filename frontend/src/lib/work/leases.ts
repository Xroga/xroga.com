/**
 * Work seen by all of a person's devices. A running task says so while it runs, and a save or publish of one
 * project happens on one device at a time. A closed tab stops renewing, so its hold ends by itself. If the
 * service cannot be reached the work still goes on: the lock inside this browser still applies.
 */
export interface Lease { held: boolean; by?: string }
export interface LeaseApi { take(resource: string, holder: string, label: string): Promise<Lease>; release(resource: string, holder: string, label: string): Promise<void> }

const RENEW_MS = 30_000;
let tab = '', before = '';
export const holderId = (): string => {
  if (tab) return tab;
  tab = globalThis.crypto.randomUUID();
  try { before = globalThis.sessionStorage?.getItem('xroga-tab') ?? ''; globalThis.sessionStorage?.setItem('xroga-tab', tab); } catch { /* Storage is off: nothing is remembered. */ }
  return tab;
};
/** Whether a hold is this tab's: its own, or left from before it was reloaded. Only for what is shown, never for who may work. */
export const holdsHere = (holder: string): boolean => holder === holderId() || (before !== '' && holder === before);

const web: LeaseApi = {
  async take(resource, holder, label) {
    const { apiFetch } = await import('@/lib/api');
    return apiFetch<Lease>('/api/work/take', { method: 'POST', body: JSON.stringify({ resource, holder, label }) });
  },
  async release(resource, holder, label) {
    const { apiFetch } = await import('@/lib/api');
    await apiFetch('/api/work/release', { method: 'POST', body: JSON.stringify({ resource, holder, label }) });
  },
};
const inBrowser = () => typeof window !== 'undefined';
const short = (label: string) => label.replace(/\s+/g, ' ').trim().slice(0, 120);

const here = new Set<string>();
/** Whether this page runs that task itself: after a reload its old hold is still there for a while, under another holder. */
export const runsHere = (resource: string): boolean => here.has(resource);
export const RUNS_CHANGED = 'xroga-runs-changed';
const changed = () => { if (inBrowser()) window.dispatchEvent(new Event(RUNS_CHANGED)); };

/** Says that a task is running, until the returned function is called. Never delays or stops the task. */
export function announce(id: string, label: string, api: LeaseApi | undefined = inBrowser() ? web : undefined): () => void {
  if (!api) return () => undefined;
  const resource = `run:${id}`.slice(0, 300), holder = holderId(), text = short(label);
  const beat = () => api.take(resource, holder, text).catch(() => undefined);
  const first = beat();
  here.add(resource); changed();
  const timer = setInterval(beat, RENEW_MS);
  return () => { clearInterval(timer); here.delete(resource); changed(); void first.then(() => api.release(resource, holder, text)).catch(() => undefined); };
}

/** Runs while this device holds the resource, waiting for another device to finish with it first. */
export async function whileLeased<T>(resource: string, label: string, waiting: (by: string) => void, run: () => Promise<T>,
  api: LeaseApi | undefined = inBrowser() ? web : undefined, pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))): Promise<T> {
  if (!api) return run();
  const name = resource.slice(0, 300), holder = holderId(), text = short(label);
  let told = false;
  for (;;) {
    const lease = await api.take(name, holder, text).catch((): Lease => ({ held: true }));
    if (lease.held) break;
    if (!told) { told = true; waiting(lease.by ?? ''); }
    await pause(3_000);
  }
  const timer = setInterval(() => void api.take(name, holder, text).catch(() => undefined), RENEW_MS);
  try { return await run(); }
  finally { clearInterval(timer); await api.release(name, holder, text).catch(() => undefined); }
}
