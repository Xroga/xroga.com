/**
 * The loop's model steps, asked of the server. The server decides who may ask, how hard the model thinks and what it
 * costs; the effort the loop names is therefore not sent.
 */
import type { BuilderDeps, BuildFiles, Written } from './loop';

export type SendStep = (body: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

/** A long error keeps its start and its end, where the cause usually is, within what the server accepts. */
const shorten = (text: string) => (text.length <= 1_000 ? text : text.slice(0, 480) + '\n…\n' + text.slice(-480));

/** Failures that usually pass on their own (LangGraph's retry rule): the server was busy or the reply was unusable. */
const PASSING = new Set([429, 502, 503, 504]);
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false, outline = '', wait = pause): Pick<BuilderDeps, 'plan' | 'write' | 'repair'> {
  const kind = repository ? { repository: true, ...(outline ? { outline } : {}) } : {};
  const ask = async (body: Record<string, unknown>, signal?: AbortSignal) => {
    for (let tried = 1; ; tried++) {
      try {
        return (await send({ ...body, attempt: newAttempt() }, signal)) as { plan?: unknown; files?: unknown; unapplied?: unknown };
      } catch (error) {
        if (tried >= 3 || signal?.aborted || !PASSING.has((error as { status?: number }).status ?? 0)) throw error;
        await wait(1_000 * 2 ** (tried - 1));
      }
    }
  };
  const files = (reply: { files?: unknown; unapplied?: unknown }): Written => {
    if (!isFiles(reply.files)) throw new Error('The builder step returned no files.');
    const missed = Array.isArray(reply.unapplied) ? reply.unapplied.filter((item): item is string => typeof item === 'string') : [];
    return missed.length ? { files: reply.files, unapplied: missed } : reply.files;
  };
  return {
    plan: async (request, _effort, signal) => {
      const { plan } = await ask({ step: 'plan', request }, signal);
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      return plan as string[];
    },
    write: async (request, plan, _effort, signal, base) => files((await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: base } : {}), ...kind }, signal))),
    repair: async (request, current, failures, _effort, signal) => files((await ask({ step: 'repair', request, files: current, failures: failures.slice(0, 40).map(shorten), ...kind }, signal))),
  };
}
