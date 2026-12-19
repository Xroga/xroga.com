/**
 * The Black Hole ∞ agent runtime — §19.
 *
 * UNDERSTAND → PLAN → ACT → OBSERVE → ADAPT → COMPLETE, with the five controls §19 requires on
 * every run: `maxSteps`, `maxToolCalls`, `deadline`, `maxEstimatedCost` and cancellation.
 *
 * ## "No uncontrolled loops" is a structural claim, not an intention
 *
 * Every one of those limits is checked at the top of each step, before any work is done, and
 * the loop's own counter is bounded independently of them. A loop that relies on the model
 * eventually emitting "done" is uncontrolled no matter how many limits surround it, because
 * the model is exactly the component that might not. So the runtime terminates on its own
 * budget and reports *why* — an agent that stops without saying which limit it hit is one
 * nobody can tune.
 *
 * ## Stopping is a first-class outcome
 *
 * `AgentOutcome.status` distinguishes completion from each way of running out. That matters
 * downstream: a run that hit its deadline halfway through a refactor must not be recorded as a
 * successful build, and §22's "do not mark generation alone as success" starts here.
 */

import { ToolResourceLock, adaptiveToolConcurrency, type ToolClaim } from '../toolCallDispatch.js';

export type AgentPhase = 'understand' | 'plan' | 'act' | 'observe' | 'adapt' | 'complete';

export type AgentStopReason =
  | 'completed'
  | 'max_steps'
  | 'max_tool_calls'
  | 'deadline'
  | 'max_cost'
  | 'cancelled'
  | 'no_progress'
  | 'failed';

export interface AgentBudget {
  /** Optional. Left out, the run has no step count at all: it ends on completion, cancellation, its deadline, its cost budget or a diagnosed lack of progress. */
  readonly maxSteps?: number;
  readonly maxToolCalls: number;
  /** Absolute epoch milliseconds. */
  readonly deadlineAt: number;
  readonly maxEstimatedCostUsd: number;
}

export interface AgentStepRecord {
  readonly index: number;
  readonly phase: AgentPhase;
  readonly summary: string;
  readonly toolCalls: number;
  readonly estimatedCostUsd: number;
}

export interface AgentStepResult {
  readonly phase: AgentPhase;
  readonly summary: string;
  /** Tool calls this step consumed. */
  readonly toolCalls?: number;
  readonly estimatedCostUsd?: number;
  /** True when the objective is met and the loop should complete. */
  readonly done?: boolean;
  /** True when the step achieved nothing — two in a row end the run. */
  readonly madeProgress?: boolean;
}

export interface AgentOutcome {
  readonly status: AgentStopReason;
  readonly steps: readonly AgentStepRecord[];
  readonly toolCallsUsed: number;
  readonly estimatedCostUsd: number;
  readonly explanation: string;
}

export interface AgentRunInput {
  readonly budget: AgentBudget;
  readonly signal?: AbortSignal;
  readonly now?: () => number;
  /**
   * Runs one step.
   *
   * Receives the record so far so a step can adapt — §19's ADAPT phase is not a separate
   * callback, it is what a step does with the observations it is handed.
   */
  readonly step: (context: {
    readonly index: number;
    readonly history: readonly AgentStepRecord[];
    /** Set when the last steps changed nothing. The step is expected to change its approach (another tool, query or order), not repeat itself. */
    readonly recovery?: { readonly attempt: number; readonly diagnosis: string };
    readonly remaining: {
      readonly steps: number;
      readonly toolCalls: number;
      readonly costUsd: number;
      readonly milliseconds: number;
    };
  }) => Promise<AgentStepResult>;
}

export class AgentBudgetError extends Error {
  readonly code = 'AGENT_BUDGET_INVALID' as const;
  constructor(message: string) {
    super(message);
    this.name = 'AgentBudgetError';
  }
}

/**
 * Validates a budget before a run starts.
 *
 * §19 requires every run to *have* these controls, so an absent or nonsensical one is refused
 * up front rather than defaulted. A silently defaulted deadline is how a run ends up with no
 * effective limit at all.
 */
export function assertAgentBudget(budget: AgentBudget, now = Date.now()): void {
  if (budget.maxSteps !== undefined && Number.isFinite(budget.maxSteps) && budget.maxSteps < 1) {
    throw new AgentBudgetError('maxSteps must be a positive number of steps.');
  }
  if (!Number.isFinite(budget.maxToolCalls) || budget.maxToolCalls < 0) {
    throw new AgentBudgetError('maxToolCalls must be zero or more.');
  }
  if (!Number.isFinite(budget.deadlineAt) || budget.deadlineAt <= now) {
    throw new AgentBudgetError('deadlineAt must be an epoch timestamp in the future.');
  }
  if (!Number.isFinite(budget.maxEstimatedCostUsd) || budget.maxEstimatedCostUsd <= 0) {
    throw new AgentBudgetError('maxEstimatedCostUsd must be greater than zero.');
  }
}

export async function runAgent(input: AgentRunInput): Promise<AgentOutcome> {
  const clock = input.now ?? Date.now;
  assertAgentBudget(input.budget, clock());

  const steps: AgentStepRecord[] = [];
  let toolCallsUsed = 0;
  let estimatedCostUsd = 0;

  // A caller may still pass its own maxSteps; Xroga adds none of its own.
  const stepCeiling = input.budget.maxSteps !== undefined && Number.isFinite(input.budget.maxSteps) ? input.budget.maxSteps : Number.POSITIVE_INFINITY;
  let stalled = 0;
  let stallDiagnosis = '';
  let identicalAfterRecovery = 0;
  let lastSummary = '';

  const finish = (status: AgentStopReason, explanation: string): AgentOutcome => ({
    status,
    steps,
    toolCallsUsed,
    estimatedCostUsd,
    explanation,
  });

  for (let index = 0; index < stepCeiling; index += 1) {
    // Every limit is checked before any work, so an exhausted budget costs nothing further.
    if (input.signal?.aborted) {
      return finish('cancelled', `Cancelled after ${steps.length} step(s).`);
    }
    if (clock() >= input.budget.deadlineAt) {
      return finish('deadline', `Deadline reached after ${steps.length} step(s).`);
    }
    if (toolCallsUsed >= input.budget.maxToolCalls && input.budget.maxToolCalls > 0) {
      return finish(
        'max_tool_calls',
        `Tool call budget of ${input.budget.maxToolCalls} exhausted after ${steps.length} step(s).`,
      );
    }
    if (estimatedCostUsd >= input.budget.maxEstimatedCostUsd) {
      return finish(
        'max_cost',
        `Estimated cost budget of $${input.budget.maxEstimatedCostUsd} reached after ${steps.length} step(s).`,
      );
    }

    let result: AgentStepResult;
    try {
      result = await input.step({
        index,
        history: steps,
        ...(stalled >= 2 ? { recovery: { attempt: stalled - 1, diagnosis: stallDiagnosis } } : {}),
        remaining: {
          steps: Number.isFinite(stepCeiling) ? stepCeiling - index : Number.MAX_SAFE_INTEGER,
          toolCalls: Math.max(0, input.budget.maxToolCalls - toolCallsUsed),
          costUsd: Math.max(0, input.budget.maxEstimatedCostUsd - estimatedCostUsd),
          milliseconds: Math.max(0, input.budget.deadlineAt - clock()),
        },
      });
    } catch (error) {
      // A cancellation surfacing as a thrown error is still a cancellation, not a failure.
      if (input.signal?.aborted) {
        return finish('cancelled', `Cancelled during step ${index + 1}.`);
      }
      return finish('failed', `Step ${index + 1} failed: ${(error as Error)?.message ?? 'unknown error'}`);
    }

    toolCallsUsed += result.toolCalls ?? 0;
    estimatedCostUsd += result.estimatedCostUsd ?? 0;
    steps.push({
      index,
      phase: result.phase,
      summary: result.summary,
      toolCalls: result.toolCalls ?? 0,
      estimatedCostUsd: result.estimatedCostUsd ?? 0,
    });

    if (result.done) {
      return finish('completed', `Completed in ${steps.length} step(s).`);
    }

    // A step that changed nothing is a signal to diagnose and change approach, not a reason to end the run.
    // Only a recovery attempt that still returns exactly the same report, with nothing marked as progress,
    // is an unrecoverable loop; any change of report or any progress resets the diagnosis.
    const sameAgain = result.summary === lastSummary;
    const idle = result.madeProgress === false || (result.madeProgress !== true && sameAgain);
    lastSummary = result.summary;
    if (!idle) {
      stalled = 0;
      identicalAfterRecovery = 0;
    } else {
      stalled += 1;
      stallDiagnosis = sameAgain
        ? 'The same report came back with no progress; use a different tool, query or order, or fetch missing evidence.'
        : 'The last step reported no progress; change approach.';
      if (stalled >= 3 && sameAgain) identicalAfterRecovery += 1;
      if (identicalAfterRecovery >= 2) {
        return finish(
          'no_progress',
          `After ${identicalAfterRecovery} recovery attempts the same result still came back with no progress; stopped after ${steps.length} step(s). The work done so far is kept and can be resumed.`,
        );
      }
    }
  }

  return finish(
    'max_steps',
    `The caller's step budget of ${stepCeiling} was used up without completing. Generation that stops at its ` +
      'step ceiling is not a success.',
  );
}

export interface CapabilityToolCall {
  readonly id: string;
  readonly capabilityId: string;
  readonly input: unknown;
}

export interface CapabilityAgentTurn {
  readonly summary: string;
  readonly toolCalls?: readonly CapabilityToolCall[];
  readonly final?: unknown;
}

export interface CapabilityTool {
  readonly id: string;
  readonly requiredAuthorities: readonly string[];
  readonly estimateMicroUsd: (input: unknown) => number;
  readonly validateInput: (input: unknown) => boolean;
  readonly execute: (input: unknown, context: { signal?: AbortSignal }) => Promise<unknown>;
  readonly validateOutput: (output: unknown) => boolean;
  readonly actualMicroUsd?: (output: unknown) => number;
  /**
   * What this call touches, for ordering inside one reply. Calls with conflicting claims (same or nested path, one
   * side writing) run in the model's order; all others run together. Left out, the tool claims its own id for
   * writing: two calls of the same tool stay ordered, calls of different tools are independent.
   */
  readonly claims?: (input: unknown) => readonly ToolClaim[];
}

export interface CapabilityObservation {
  readonly callId: string;
  readonly capabilityId: string;
  /** The tool's output; null when the call failed. */
  readonly output: unknown;
  /** Present exactly when the call failed. The model receives it as the result of that call id. */
  readonly error?: string;
}

export interface CapabilityAgentResult extends AgentOutcome {
  readonly final: unknown | null;
  readonly observations: readonly CapabilityObservation[];
}

/**
 * Tool-using agent loop built on the existing bounded runtime. Tools are capabilities already
 * resolved by the registry; model output can request them, but cannot grant their authority.
 *
 * Calls of one reply are started together through the shared `ToolResourceLock`: independent calls overlap,
 * calls whose claims conflict wait for the earlier one. A call that fails (rejected input, tool error, invalid
 * output, refused reservation) is reported back under its own call id and never discards, cancels or hides the
 * others. Calls that the model was never allowed to make (unexposed capability, missing authority) still fail
 * the whole run before anything starts. Concurrency has no fixed number: `concurrencyHealth` (live provider
 * health) feeds `adaptiveToolConcurrency`.
 */
export async function runCapabilityAgent(input: {
  budget: AgentBudget;
  tools: readonly CapabilityTool[];
  authorities: ReadonlySet<string>;
  signal?: AbortSignal;
  reserveCost: (input: { callId: string; capabilityId: string; estimatedMicroUsd: number }) => Promise<{ settle(actualMicroUsd: number): Promise<void>; release(): Promise<void> }>;
  turn: (context: { index: number; history: readonly AgentStepRecord[]; observations: readonly CapabilityObservation[] }) => Promise<CapabilityAgentTurn>;
  validateFinal: (output: unknown) => boolean;
  concurrencyHealth?: () => { status: string; recentFailureRate?: number } | undefined;
}): Promise<CapabilityAgentResult> {
  const tools = new Map(input.tools.map((tool) => [tool.id, tool]));
  const observations: CapabilityObservation[] = [];
  let final: unknown | null = null;
  const outcome = await runAgent({
    budget: input.budget,
    signal: input.signal,
    step: async ({ index, history, remaining }) => {
      const turn = await input.turn({ index, history, observations });
      if (turn.final !== undefined) {
        if (!input.validateFinal(turn.final)) throw new Error('Agent final output failed validation.');
        final = turn.final;
        return { phase: 'complete', summary: turn.summary, done: true, madeProgress: true };
      }
      const calls = turn.toolCalls ?? [];
      if (!calls.length) return { phase: 'adapt', summary: turn.summary, madeProgress: false };
      if (calls.length > remaining.toolCalls) throw new Error('Tool call budget would be exceeded.');
      const estimates = calls.map((call) => {
        const candidate = tools.get(call.capabilityId);
        return candidate ? Math.max(0, Math.round(candidate.estimateMicroUsd(call.input))) : 0;
      });
      if (estimates.reduce((sum, value) => sum + value, 0) / 1_000_000 > remaining.costUsd) {
        throw new Error('Estimated capability cost would exceed the run budget.');
      }
      // Calls the model had no right to make end the run before any call starts.
      for (const call of calls) {
        const tool = tools.get(call.capabilityId);
        if (!tool) throw new Error(`Capability was not exposed to this run: ${call.capabilityId}`);
        const missing = tool.requiredAuthorities.find((authority) => !input.authorities.has(authority));
        if (missing) throw new Error(`Capability ${tool.id} requires authority ${missing}`);
      }
      const lock = new ToolResourceLock((load) => adaptiveToolConcurrency(input.concurrencyHealth?.(), load));
      const settled = await Promise.all(calls.map((call, callIndex) => {
        const tool = tools.get(call.capabilityId)!;
        const estimatedMicroUsd = estimates[callIndex]!;
        let claims: readonly ToolClaim[];
        try { claims = tool.claims?.(call.input) ?? [{ key: `capability/${tool.id}`, mode: 'write' }]; }
        catch { claims = [{ key: 'capability', mode: 'write' }]; }
        return lock.run(claims, async (): Promise<{ observation: CapabilityObservation; costUsd: number }> => {
          const failed = (error: unknown): { observation: CapabilityObservation; costUsd: number } => ({
            observation: { callId: call.id, capabilityId: tool.id, output: null, error: (error as Error)?.message || 'Capability call failed.' },
            costUsd: 0,
          });
          if (!tool.validateInput(call.input)) return failed(new Error(`Invalid input for capability ${tool.id}`));
          let reservation: Awaited<ReturnType<typeof input.reserveCost>>;
          try { reservation = await input.reserveCost({ callId: call.id, capabilityId: tool.id, estimatedMicroUsd }); }
          catch (error) { return failed(error); }
          try {
            const output = await tool.execute(call.input, { signal: input.signal });
            if (!tool.validateOutput(output)) throw new Error(`Invalid output from capability ${tool.id}`);
            const actualMicroUsd = Math.max(0, Math.round(tool.actualMicroUsd?.(output) ?? estimatedMicroUsd));
            if (actualMicroUsd > estimatedMicroUsd) throw new Error(`Capability ${tool.id} exceeded its reservation.`);
            await reservation.settle(actualMicroUsd);
            return { observation: { callId: call.id, capabilityId: tool.id, output }, costUsd: estimatedMicroUsd / 1_000_000 };
          } catch (error) {
            await reservation.release().catch(() => undefined);
            return failed(error);
          }
        }, input.signal).catch((error) => ({
          observation: { callId: call.id, capabilityId: tool.id, output: null, error: (error as Error)?.message || 'Capability call was cancelled.' } as CapabilityObservation,
          costUsd: 0,
        }));
      }));
      // Results go back in the model's own call order, whatever order they finished in.
      for (const entry of settled) observations.push(entry.observation);
      const estimatedCostUsd = settled.reduce((sum, entry) => sum + entry.costUsd, 0);
      const succeeded = settled.some((entry) => !entry.observation.error);
      return { phase: 'observe', summary: turn.summary, toolCalls: calls.length, estimatedCostUsd, madeProgress: succeeded };
    },
  });
  return { ...outcome, final, observations };
}
