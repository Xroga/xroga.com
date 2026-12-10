/**
 * The loop's model steps, asked of the server. The server decides who may ask, how hard the model thinks and what it
 * costs; the effort the loop names is therefore not sent.
 */
import type { BuilderDeps, BuildFiles, Given, Need, Written } from './loop';

export type SendStep = (body: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

interface Reply { plan?: unknown; skills?: unknown; question?: unknown; findings?: unknown; files?: unknown; unapplied?: unknown; partial?: boolean; need?: Partial<Need>; report?: unknown }
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/** A long error keeps its start and its end, where the cause usually is, within what the server accepts. */
const shorten = (text: string) => (text.length <= 1_000 ? text : text.slice(0, 480) + '\n…\n' + text.slice(-480));

/** Failures that usually pass on their own (LangGraph's retry rule): the server was busy or the reply was unusable. */
const PASSING = new Set([429, 502, 503, 504]);
/** A step that has not answered by now is given up on and tried again, as LangGraph's run timeout does. */
// Longer than the server's own limit, so a large file still being written is never thrown away here; the server
// gives up on a silent call itself, after 75 seconds.
const STEP_MS = 330_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false, wait = pause, given: Given = {}, limit = STEP_MS): Pick<BuilderDeps, 'plan' | 'write' | 'repair' | 'review'> {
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
        if (late && !signal?.aborted) error = Object.assign(new Error('The builder took too long to answer.'), { status: 504 });
        if (tried >= 3 || signal?.aborted || !PASSING.has((error as { status?: number }).status ?? 0)) throw error;
        await wait(1_000 * 2 ** (tried - 1));
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
      }
    }
  };
  const files = (reply: Reply): Written => {
    if (typeof reply.question === 'string' && reply.question && !reply.files) return { question: reply.question };
    if (reply.need) return { need: { read: strings(reply.need.read), search: strings(reply.need.search), web: strings(reply.need.web) } };
    if (!isFiles(reply.files)) throw new Error('The builder step returned no files.');
    const missed = strings(reply.unapplied);
    const told = typeof reply.report === 'string' && reply.report ? { report: reply.report } : {};
    return missed.length || reply.partial || told.report ? { files: reply.files, unapplied: missed, ...(reply.partial ? { partial: true } : {}), ...told } : reply.files;
  };
  return {
    plan: async (request, _effort, signal, history) => {
      const { plan, skills, question } = await ask({ step: 'plan', request, ...(history?.length ? { history } : {}), ...given }, signal);
      if (typeof question === 'string' && question) return { plan: [], question };
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      return strings(skills).length ? { plan: plan as string[], skills: strings(skills) } : plan as string[];
    },
    review: async (request, current, signal, history, picture) => strings((await ask({ step: 'review', request, files: current, ...(history?.length ? { history } : {}), ...(picture ? { picture } : {}), ...given }, signal)).findings),
    write: async (request, plan, _effort, signal, base, more) => files(await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: base } : {}), ...more, ...given, ...kind }, signal)),
    repair: async (request, current, failures, _effort, signal, more) => {
      const rest = { ...more, written: undefined };
      return files(await ask({ step: 'repair', request, files: current, failures: failures.slice(0, 40).map(shorten), ...rest, ...kind }, signal));
    },
  };
}
