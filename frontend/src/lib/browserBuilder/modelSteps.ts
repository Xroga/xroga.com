/**
 * The loop's model steps, asked of the server. The server decides who may ask and what it costs. For a repair the loop
 * says whether an earlier repair already failed, which is the only thing that makes the model think longer.
 */
import type { BuilderDeps, BuildFiles, Everywhere, Given, Need, Written } from './loop';

/** Which run of a step this is. `rejoin` means it may already be under way or finished on the server. */
export interface StepTurn { id: string; rejoin: boolean }
/** `alive` is called whenever the server sends anything for this step, so the wait is for silence, not for a clock. */
export type SendStep = ((body: Record<string, unknown>, signal?: AbortSignal, alive?: () => void, turn?: StepTurn) => Promise<unknown>) & { stop?: (id: string) => void };
/** The ids of the steps under way, kept so that a page that reloads joins its step again instead of paying for a second one. */
export interface StepIds { get(step: string): string | undefined; set(step: string, id?: string): void }

const inMemory = (): StepIds => { const held = new Map<string, string>(); return { get: (step) => held.get(step), set: (step, id) => { if (id) held.set(step, id); else held.delete(step); } }; };
/** The server keeps a finished step this long. */
const JOINABLE_MS = 10 * 60_000;
/** The ids kept in this browser under one build's own key. */
export function storedStepIds(storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, key: string, now = Date.now): StepIds {
  // A step may run for longer than its reply is kept, so an id is good for the longest step and the keeping after it.
  const read = (): Record<string, { id: string; at: number }> => { try { return Object.fromEntries(Object.entries(JSON.parse(storage().getItem(key) ?? '{}') as Record<string, { id: string; at: number }>).filter(([, item]) => now() - item.at < STEP_MS + JOINABLE_MS)); } catch { return {}; } };
  return {
    get: (step) => read()[step]?.id,
    set: (step, id) => {
      const { [step]: _old, ...held } = read();
      const next = id ? { ...held, [step]: { id, at: now() } } : held;
      try { if (Object.keys(next).length) storage().setItem(key, JSON.stringify(next)); else storage().removeItem(key); } catch { /* full or closed storage only loses the rejoining after a reload */ }
    },
  };
}
/** Tells one step's work from another's. What the person attached is left out: a reloaded page no longer has it. */
function stepName(body: Record<string, unknown>): string {
  const { attachments: _attachments, material: _material, ...work } = body;
  const text = JSON.stringify(work);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); a = Math.imul(a ^ code, 16777619); b = (Math.imul(b, 33) + code) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + ':' + text.length;
}

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

interface Reply { planFirst?: unknown; depth?: unknown; buildPlan?: unknown; everywhere?: Everywhere; parts?: unknown; agreement?: unknown; plan?: unknown; skills?: unknown; question?: unknown; findings?: unknown; files?: unknown; removed?: unknown; unapplied?: unknown; partial?: boolean; project?: unknown; use?: unknown; need?: Partial<Need>; report?: unknown }
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/** An attached table that Xroga put into the app. Its rows are the person's own and stay here: the model sees what it holds. */
/** Attached tables, 3D models, pictures, sound and video that Xroga put in whole. */
export const TABLE_FILE = /(?:^|\/)xroga-(?:table|model|asset)-[a-z0-9_-]+\.js$/;
/** A library Xroga wrote into the app. It is large and never changed by a step, so only the names it exports are sent. */
const HELPER = /^\/\/ Written by Xroga\./;
const namesOf = (body: string) => `// Written by Xroga. A ready library: import from it, never write or change this file. Only its exports are shown.\n${body.trimEnd().slice(body.trimEnd().lastIndexOf('\n') + 1)}\n`;
const held_ = (path: string, body: string) => TABLE_FILE.test(path) || HELPER.test(body);
export const withoutRows = (files: BuildFiles): BuildFiles => (Object.entries(files).some(([path, body]) => held_(path, body))
  ? Object.fromEntries(Object.entries(files).map(([path, body]) => [path, TABLE_FILE.test(path) ? body.slice(0, body.indexOf('\n') + 1) || body.slice(0, 2_000) : HELPER.test(body) ? namesOf(body) : body])) : files);

/** A long error keeps its start and its end, where the cause usually is, within what the server accepts. */
const shorten = (text: string) => (text.length <= 12_000 ? text : text.slice(0, 5_900) + '\n…\n' + text.slice(-5_900));

/** Failures that usually pass on their own (LangGraph's retry rule): the server was busy or the reply was unusable. */
const PASSING = new Set([429, 502, 503, 504]);
/**
 * A step is given up on only when nothing arrives for this long, and every sign of life from the server starts the
 * count again, so a large reply that is still being written is never cut off by a clock. The server sends a line at
 * least every couple of seconds while the model works and itself stops a silent model after 25 to 75 seconds, so this
 * is only reached when the server or the connection has gone quiet.
 */
const SILENT_MS = 120_000;
/**
 * Before the first sign of life the server may be reading attached files and linked pages or waiting for its turn,
 * none of which sends anything, and an older server sends nothing until the reply is whole. That wait is bounded
 * separately and longer. It is not measured: it only has to outlast the server's own silent-call limit and preparation.
 */
const FIRST_SIGN_MS = 300_000;
/** How long an id is worth keeping while its step is still being written. */
const STEP_MS = 3_600_000;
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

const REVIEW_MS = 120_000;

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false, wait = pause, given: Given = {}, limit?: number, online = backOnline, ids: StepIds = inMemory()): Pick<BuilderDeps, 'plan' | 'write' | 'repair' | 'review'> {
  const kind = repository ? { repository: true } : {};
  // The chat's other builds stay here: their files are read in this browser when the model asks for one. Sent along, they had every
  // step of a chat with a second product refused. Read at each step, because the material can change while the build runs.
  const sent = () => { const { others: _others, ...rest } = given; return rest; };
  const ask = async (body: Record<string, unknown>, signal?: AbortSignal) => {
    const name = stepName(body), before = ids.get(name);
    let turn: StepTurn = { id: before ?? crypto.randomUUID(), rejoin: before !== undefined };
    ids.set(name, turn.id);
    const anew = () => { turn = { id: crypto.randomUUID(), rejoin: false }; ids.set(name, turn.id); };
    for (let tried = 1; ; tried++) {
      const own = new AbortController();
      const stop = () => own.abort();
      signal?.addEventListener('abort', stop, { once: true });
      // Only silence ends a step: a reply that is still arriving is never cut off. A silent one is a held connection, not a
      // sign that the work needs less thought, so it is asked again exactly as it was.
      let late = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => { late = true; own.abort(); }, ms); };
      arm(limit ?? FIRST_SIGN_MS);
      try {
        const reply = (await send({ ...body, attempt: newAttempt() }, own.signal, () => arm(limit ?? SILENT_MS), turn)) as Reply;
        ids.set(name);
        return reply;
      } catch (error) {
        // A server from before one chat could hold several products refuses the list of them: ask as it expects.
        if (body.projects && (error as { status?: number }).status === 400) { body = { ...body, projects: undefined }; tried = 0; continue; }
        // Stop is said to the server: a connection that only closed is taken for one that will come back.
        if (signal?.aborted) { ids.set(name); send.stop?.(turn.id); throw error; }
        const status = late ? 504 : (error as { status?: number }).status;
        // The id is known there for other work, which can only be a mix-up here: this work is asked for under its own.
        if (status === 409 && turn.rejoin) { anew(); tried = 0; continue; }
        // No answer, or a gateway's: the step may still be running or finished there, so the same one is asked for again.
        const lost = !late && (unreached(error) || (status ?? 0) >= 500);
        if (lost) turn = { id: turn.id, rejoin: true }; else { if (late) send.stop?.(turn.id); anew(); }
        if (late) { error = Object.assign(new Error('The builder took too long to answer.'), { status: 504 }); }
        // While the computer is offline nothing was tried, so it is not counted as a try.
        if (unreached(error) && globalThis.navigator?.onLine === false && !signal?.aborted) { await online(signal); if (signal?.aborted) throw error; tried = 0; continue; }
        const asked = Number((error as { data?: { retryAfterMs?: unknown } }).data?.retryAfterMs) || 0;
        if (tried >= 3 || signal?.aborted || asked > LONGEST_ASKED_MS || !(unreached(error) || PASSING.has((error as { status?: number }).status ?? -1))) { if (!unreached(error)) ids.set(name); throw error; }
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
    if (isFiles(reply.files)) reply = { ...reply, files: Object.fromEntries(Object.entries(reply.files).filter(([path]) => !(held[path] !== undefined && held_(path, held[path]!)))) };
    if (typeof reply.question === 'string' && reply.question && !reply.files) return { question: reply.question };
    if ((reply.project === 'new' || typeof reply.project === 'number') && !reply.files) return { project: reply.project, ...(reply.use === true ? { use: true } : {}) };
    if (reply.need) return { need: { read: strings(reply.need.read), search: strings(reply.need.search), web: strings(reply.need.web), ...(strings(reply.need.app).length ? { app: strings(reply.need.app) } : {}), ...(strings(reply.need.docs).length ? { docs: strings(reply.need.docs) } : {}), ...(strings(reply.need.skill).length ? { skill: strings(reply.need.skill) } : {}), ...(strings(reply.need.open).length ? { open: strings(reply.need.open) } : {}), ...(strings(reply.need.database).length ? { database: strings(reply.need.database) } : {}), ...(strings(reply.need.over).length ? { over: strings(reply.need.over) } : {}) } };
    if (reply.planFirst === true && !reply.files) return { planFirst: true };
    if (!isFiles(reply.files)) throw new Error('The builder step returned no files.');
    const missed = strings(reply.unapplied);
    const told = { ...(typeof reply.report === 'string' && reply.report ? { report: reply.report } : {}), ...(strings(reply.buildPlan).length ? { buildPlan: strings(reply.buildPlan) } : {}) };
    const removed = strings(reply.removed);
    const gone = removed.length ? { removed } : {};
    const far = reply.everywhere ? { everywhere: reply.everywhere } : {};
    return missed.length || removed.length || reply.partial || told.report || told.buildPlan || reply.everywhere ? { files: reply.files, ...gone, unapplied: missed, ...(reply.partial ? { partial: true } : {}), ...told, ...far } : reply.files;
  };
  return {
    // Sent once and never again: a look-over that gets no answer is left out, so it costs one call at most.
    review: async (request, current, picture, signal, history) => {
      const own = new AbortController();
      const stop = () => own.abort();
      signal?.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(stop, limit ?? REVIEW_MS);
      try {
        const reply = (await send({ step: 'review', attempt: newAttempt(), request, files: withoutRows(current), picture, ...(history?.length ? { history } : {}) }, own.signal, () => {}, { id: crypto.randomUUID(), rejoin: false })) as Reply;
        return strings(reply.findings).slice(0, 5);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
      }
    },
    plan: async (request, _effort, signal, history, about) => {
      const { plan, skills, question, parts, agreement, depth } = await ask({ step: 'plan', request, ...(history?.length ? { history } : {}), ...(about?.files ? { files: withoutRows(about.files) } : {}), ...(about?.outline ? { outline: about.outline } : {}), ...(about?.notes ? { notes: about.notes } : {}), ...(about?.repository ? { repository: true } : {}), ...sent() }, signal);
      if (typeof question === 'string' && question) return { plan: [], question };
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      const shares = Array.isArray(parts) && parts.length > 1 && typeof agreement === 'string' ? { parts: parts.map(strings), agreement } : undefined;
      const deep = depth === 'max' ? { depth: 'max' as const } : about ? { depth: 'high' as const } : depth === 'none' ? { depth: 'none' as const } : undefined;
      return strings(skills).length || shares || deep ? { plan: plan as string[], ...(strings(skills).length ? { skills: strings(skills) } : {}), ...shares, ...deep } : plan as string[];
    },
    write: async (request, plan, _effort, signal, base, more) => files(await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: withoutRows(base) } : {}), ...more, ...sent(), ...kind }, signal), base),
    repair: async (request, current, failures, effort, signal, more) => {
      const rest = { ...more, written: undefined };
      // What the plan judged is where the work started; a repair is never made with less thought than its own failures call for.
      const order = ['none', 'high', 'max'], planned = (more as { effort?: string } | undefined)?.effort;
      const hard = planned && order.indexOf(planned) > order.indexOf(effort) ? planned : effort;
      return files(await ask({ step: 'repair', request, files: withoutRows(current), failures: failures.slice(0, 400).map(shorten), ...rest, effort: hard, ...kind }, signal), current);
    },
  };
}
