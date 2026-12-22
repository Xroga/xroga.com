/**
 * The loop's model steps, asked of the server. The server decides who may ask and what it costs. For a repair the loop
 * says whether an earlier repair already failed, which is the only thing that makes the model think longer.
 */
import type { BuilderDeps, BuildFiles, Given, Need, Written } from './loop';

/** `alive` is called whenever the server sends anything for this step, so the wait is for silence, not for a clock. */
export type SendStep = (body: Record<string, unknown>, signal?: AbortSignal, alive?: () => void) => Promise<unknown>;

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

interface Reply { buildPlan?: unknown; parts?: unknown; agreement?: unknown; plan?: unknown; skills?: unknown; question?: unknown; findings?: unknown; files?: unknown; unapplied?: unknown; partial?: boolean; need?: Partial<Need>; report?: unknown }
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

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
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false, wait = pause, given: Given = {}, limit?: number): Pick<BuilderDeps, 'plan' | 'write' | 'repair'> {
  const kind = repository ? { repository: true } : {};
  const ask = async (first: Record<string, unknown>, signal?: AbortSignal) => {
    let body = first;
    for (let tried = 1; ; tried++) {
      // A repair that thinks hard and then goes silent gets nothing back later either (a fifteen minute one failed the
      // whole build). It is asked again as a plain patch, which answers in seconds. Only silence ends a step: a reply that
      // is still arriving, thinking or writing, is never cut off by a fixed time and started again from nothing.
      const thinking = body.step === 'repair' && (body.effort === 'high' || body.effort === 'max');
      const own = new AbortController();
      const stop = () => own.abort();
      signal?.addEventListener('abort', stop, { once: true });
      let late = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => { late = true; own.abort(); }, ms); };
      arm(limit ?? FIRST_SIGN_MS);
      try {
        return (await send({ ...body, attempt: newAttempt() }, own.signal, () => arm(limit ?? SILENT_MS))) as Reply;
      } catch (error) {
        if (late && !signal?.aborted) { error = Object.assign(new Error('The builder took too long to answer.'), { status: 504 }); if (thinking) body = { ...body, effort: 'none' }; }
        if (tried >= 3 || signal?.aborted || !PASSING.has((error as { status?: number }).status ?? 0)) throw error;
        await wait(1_000 * 2 ** (tried - 1) * (0.75 + Math.random() * 0.5));
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
      }
    }
  };
  const files = (reply: Reply): Written => {
    if (typeof reply.question === 'string' && reply.question && !reply.files) return { question: reply.question };
    if (reply.need) return { need: { read: strings(reply.need.read), search: strings(reply.need.search), web: strings(reply.need.web), ...(strings(reply.need.app).length ? { app: strings(reply.need.app) } : {}), ...(strings(reply.need.docs).length ? { docs: strings(reply.need.docs) } : {}), ...(strings(reply.need.open).length ? { open: strings(reply.need.open) } : {}), ...(strings(reply.need.skill).length ? { skill: strings(reply.need.skill) } : {}) } };
    if (!isFiles(reply.files)) throw new Error('The builder step returned no files.');
    const missed = strings(reply.unapplied);
    const told = { ...(typeof reply.report === 'string' && reply.report ? { report: reply.report } : {}), ...(strings(reply.buildPlan).length ? { buildPlan: strings(reply.buildPlan) } : {}) };
    return missed.length || reply.partial || told.report || told.buildPlan ? { files: reply.files, unapplied: missed, ...(reply.partial ? { partial: true } : {}), ...told } : reply.files;
  };
  return {
    plan: async (request, _effort, signal, history) => {
      const { plan, skills, question, parts, agreement } = await ask({ step: 'plan', request, ...(history?.length ? { history } : {}), ...given }, signal);
      if (typeof question === 'string' && question) return { plan: [], question };
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      const shares = Array.isArray(parts) && parts.length > 1 && typeof agreement === 'string' ? { parts: parts.map(strings), agreement } : undefined;
      return strings(skills).length || shares ? { plan: plan as string[], ...(strings(skills).length ? { skills: strings(skills) } : {}), ...shares } : plan as string[];
    },
    write: async (request, plan, _effort, signal, base, more) => files(await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: base } : {}), ...more, ...given, ...kind }, signal)),
    repair: async (request, current, failures, effort, signal, more) => {
      const rest = { ...more, written: undefined };
      return files(await ask({ step: 'repair', request, files: current, failures: failures.slice(0, 400).map(shorten), effort, ...rest, ...kind }, signal));
    },
  };
}
