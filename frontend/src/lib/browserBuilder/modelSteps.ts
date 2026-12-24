/**
 * The loop's model steps, asked of the server. The server decides who may ask and what it costs. For a repair the loop
 * says whether an earlier repair already failed, which is the only thing that makes the model think longer.
 */
import type { BuilderDeps, BuildFiles, Everywhere, Given, Need, Written } from './loop';

export type SendStep = (body: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

interface Reply { everywhere?: Everywhere; parts?: unknown; agreement?: unknown; plan?: unknown; skills?: unknown; question?: unknown; findings?: unknown; files?: unknown; unapplied?: unknown; partial?: boolean; project?: unknown; use?: unknown; need?: Partial<Need>; report?: unknown }
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/** An attached table that Xroga put into the app. Its rows are the person's own and stay here: the model sees what it holds. */
/** Attached tables and 3D models that Xroga put in whole. */
export const TABLE_FILE = /(?:^|\/)xroga-(?:table|model)-[a-z0-9_-]+\.js$/;
export const withoutRows = (files: BuildFiles): BuildFiles => (Object.keys(files).some((path) => TABLE_FILE.test(path))
  ? Object.fromEntries(Object.entries(files).map(([path, body]) => [path, TABLE_FILE.test(path) ? body.slice(0, body.indexOf('\n') + 1) || body.slice(0, 2_000) : body])) : files);

/** A long error keeps its start and its end, where the cause usually is, within what the server accepts. */
const shorten = (text: string) => (text.length <= 1_000 ? text : text.slice(0, 480) + '\n…\n' + text.slice(-480));

/** Failures that usually pass on their own (LangGraph's retry rule): the server was busy or the reply was unusable. */
const PASSING = new Set([429, 502, 503, 504]);
/** A step that has not answered by now is given up on and tried again, as LangGraph's run timeout does. */
// Longer than the server's own limit, so a large file still being written is never thrown away here; the server
// gives up on a silent call itself, after 75 seconds.
const STEP_MS = 930_000;
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done) => {
  const timer = setTimeout(done, ms);
  // Stop ends a wait at once, however long it was going to be.
  signal?.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
});
/** The longest wait a provider may ask for that is still waited out; a longer one is told to the person. */
const LONGEST_ASKED_MS = 60_000;

/** No answer came because the connection failed, which says nothing about the request itself. */
const unreached = (error: unknown) => (error as { status?: number }).status === 0 || (error instanceof TypeError && (error as { status?: number }).status === undefined);
/** Waits for as long as this computer has no connection. It asks nothing and costs nothing meanwhile. */
export function backOnline(signal?: AbortSignal, view: Pick<Window, 'addEventListener' | 'removeEventListener'> | undefined = globalThis.window, browser: { onLine?: boolean } | undefined = globalThis.navigator): Promise<void> {
  if (!view?.addEventListener || browser?.onLine !== false) return Promise.resolve();
  return new Promise((done) => {
    const over = () => { view.removeEventListener('online', over); signal?.removeEventListener('abort', over); done(); };
    view.addEventListener('online', over);
    signal?.addEventListener('abort', over, { once: true });
  });
}

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false, wait = pause, given: Given = {}, limit = STEP_MS, online = backOnline): Pick<BuilderDeps, 'plan' | 'write' | 'repair'> {
  const kind = repository ? { repository: true } : {};
  const ask = async (body: Record<string, unknown>, signal?: AbortSignal) => {
    for (let tried = 1; ; tried++) {
      const own = new AbortController();
      const stop = () => own.abort();
      signal?.addEventListener('abort', stop, { once: true });
      let late = false;
      const timer = setTimeout(() => { late = true; own.abort(); }, limit);
      try {
        return (await send({ ...body, attempt: newAttempt() }, own.signal)) as Reply;
      } catch (error) {
        // A server from before one chat could hold several products refuses the list of them: ask as it expects.
        if (body.projects && (error as { status?: number }).status === 400) { body = { ...body, projects: undefined }; tried = 0; continue; }
        if (late && !signal?.aborted) error = Object.assign(new Error('The builder took too long to answer.'), { status: 504 });
        // While the computer is offline nothing was tried, so it is not counted as a try.
        if (unreached(error) && globalThis.navigator?.onLine === false && !signal?.aborted) { await online(signal); if (signal?.aborted) throw error; tried = 0; continue; }
        const asked = Number((error as { data?: { retryAfterMs?: unknown } }).data?.retryAfterMs) || 0;
        if (tried >= 3 || signal?.aborted || asked > LONGEST_ASKED_MS || !(unreached(error) || PASSING.has((error as { status?: number }).status ?? -1))) throw error;
        await wait(Math.max(asked, 1_000 * 2 ** (tried - 1)) * (asked ? 1 : 0.75 + Math.random() * 0.5), signal);
        if (signal?.aborted) throw error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
      }
    }
  };
  const files = (reply: Reply, held: BuildFiles = {}): Written => {
    // The model saw one line of an attached table, so whatever it writes there would lose the rows.
    if (isFiles(reply.files)) reply = { ...reply, files: Object.fromEntries(Object.entries(reply.files).filter(([path]) => !(TABLE_FILE.test(path) && held[path] !== undefined))) };
    if (typeof reply.question === 'string' && reply.question && !reply.files) return { question: reply.question };
    if ((reply.project === 'new' || typeof reply.project === 'number') && !reply.files) return { project: reply.project, ...(reply.use === true ? { use: true } : {}) };
    if (reply.need) return { need: { read: strings(reply.need.read), search: strings(reply.need.search), web: strings(reply.need.web), ...(strings(reply.need.app).length ? { app: strings(reply.need.app) } : {}), ...(strings(reply.need.docs).length ? { docs: strings(reply.need.docs) } : {}), ...(strings(reply.need.open).length ? { open: strings(reply.need.open) } : {}), ...(strings(reply.need.database).length ? { database: strings(reply.need.database) } : {}), ...(strings(reply.need.over).length ? { over: strings(reply.need.over) } : {}) } };
    if (!isFiles(reply.files)) throw new Error('The builder step returned no files.');
    const missed = strings(reply.unapplied);
    const told = typeof reply.report === 'string' && reply.report ? { report: reply.report } : {};
    const far = reply.everywhere ? { everywhere: reply.everywhere } : {};
    return missed.length || reply.partial || told.report || reply.everywhere ? { files: reply.files, unapplied: missed, ...(reply.partial ? { partial: true } : {}), ...told, ...far } : reply.files;
  };
  return {
    plan: async (request, _effort, signal, history) => {
      const { plan, skills, question, parts, agreement } = await ask({ step: 'plan', request, ...(history?.length ? { history } : {}), ...given }, signal);
      if (typeof question === 'string' && question) return { plan: [], question };
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      const shares = Array.isArray(parts) && parts.length > 1 && typeof agreement === 'string' ? { parts: parts.map(strings), agreement } : undefined;
      return strings(skills).length || shares ? { plan: plan as string[], ...(strings(skills).length ? { skills: strings(skills) } : {}), ...shares } : plan as string[];
    },
    write: async (request, plan, _effort, signal, base, more) => files(await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: withoutRows(base) } : {}), ...more, ...given, ...kind }, signal), base),
    repair: async (request, current, failures, effort, signal, more) => {
      const rest = { ...more, written: undefined };
      return files(await ask({ step: 'repair', request, files: withoutRows(current), failures: failures.slice(0, 40).map(shorten), effort, ...rest, ...kind }, signal), current);
    },
  };
}
