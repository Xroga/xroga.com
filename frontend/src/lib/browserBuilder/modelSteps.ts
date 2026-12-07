/**
 * The loop's model steps, asked of the server. The server decides who may ask, how hard the model thinks and what it
 * costs; the effort the loop names is therefore not sent.
 */
import type { BuilderDeps, BuildFiles } from './loop';

export type SendStep = (body: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;

const isFiles = (value: unknown): value is BuildFiles =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every((body) => typeof body === 'string');

export function modelSteps(send: SendStep, newAttempt: () => string = () => crypto.randomUUID(), repository = false): Pick<BuilderDeps, 'plan' | 'write' | 'repair'> {
  const kind = repository ? { repository: true } : {};
  const ask = async (body: Record<string, unknown>, signal?: AbortSignal) => (await send({ ...body, attempt: newAttempt() }, signal)) as { plan?: unknown; files?: unknown };
  const files = (value: unknown) => {
    if (!isFiles(value)) throw new Error('The builder step returned no files.');
    return value;
  };
  return {
    plan: async (request, _effort, signal) => {
      const { plan } = await ask({ step: 'plan', request }, signal);
      if (!Array.isArray(plan) || !plan.every((item) => typeof item === 'string')) throw new Error('The builder step returned no plan.');
      return plan as string[];
    },
    write: async (request, plan, _effort, signal, base) => files((await ask({ step: 'write', request, plan: [...plan], ...(base ? { files: base } : {}), ...kind }, signal)).files),
    repair: async (request, current, failures, _effort, signal) => files((await ask({ step: 'repair', request, files: current, failures: failures.slice(0, 40), ...kind }, signal)).files),
  };
}
