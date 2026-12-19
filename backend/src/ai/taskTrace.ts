import { randomUUID } from 'node:crypto';

/**
 * One identifier that follows a task across the browser, the API, the model calls and the files it writes, so a slow or
 * stalled task can be explained from log lines instead of guessed at. The browser makes the id and sends it in
 * `X-Xroga-Trace`; a request without a usable one gets a fresh id here. It is not a credential and grants nothing.
 */
const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;

export function traceIdFrom(header: unknown): string {
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === 'string' && TRACE_ID.test(value) ? value : randomUUID();
}

export interface StepTraceInput {
  traceId: string;
  step: string;
  effort?: string;
  startedAt: number;
  /** Times are epoch milliseconds, or 0 when it never happened. */
  firstFileAt: number;
  firstModelAt: number;
  modelCalls: number;
  reasoningOnlyStops: number;
  outcome: 'ok' | 'stalled' | 'failed' | 'cancelled';
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  thoughtCharacters: number;
  answerCharacters: number;
  now?: number;
}

/** What one builder step cost and where its time went. Numbers and names only: no request, reply or reasoning text. */
export function stepTraceRecord(input: StepTraceInput): Record<string, unknown> {
  const now = input.now ?? Date.now();
  const since = (at: number) => (at ? Math.max(0, at - input.startedAt) : null);
  return {
    traceId: input.traceId, step: input.step, effort: input.effort ?? null, outcome: input.outcome,
    firstModelByteMs: since(input.firstModelAt), firstFileMs: since(input.firstFileAt), totalMs: Math.max(0, now - input.startedAt),
    modelCalls: input.modelCalls, reasoningOnlyStops: input.reasoningOnlyStops,
    inputTokens: input.inputTokens ?? null, outputTokens: input.outputTokens ?? null, reasoningTokens: input.reasoningTokens ?? null,
    thoughtCharacters: input.thoughtCharacters, answerCharacters: input.answerCharacters,
  };
}
