import {
  Agent,
} from '@cline/sdk';

/** The SDK default is unbounded; a looping model must hit a ceiling instead of spending without limit. */

import type {
  SoftwareExecutionContract,
  SoftwareRunEvidence,
} from './contracts.js';

import type {
  SoftwareRunEvent,
  SoftwareRunEventSink,
} from './runEvents.js';

import type {
  SoftwareAgentToolHost,
} from './toolHost.js';

import type {
  SoftwareAgentModelRoute,
} from './agentModelRoute.js';

import {
  assertSoftwareAgentModelRoute,
} from './agentModelRoute.js';

import {
  buildSoftwareAgentPrompt,
} from './softwareAgentPrompt.js';

import {
  createAgentEvidence,
} from './createAgentEvidence.js';

import {
  createXrogaSoftwareTools,
} from './xrogaTools.js';

import {
  evaluateSoftwareCompletion,
} from './completionGate.js';

import {
  VerificationContinuationTracker,
} from './verificationContinuationPolicy.js';

import {
  ToolResourceLock,
  adaptiveToolConcurrency,
  softwareToolClaims,
} from '../toolCallDispatch.js';

import {
  getModelRuntimeHealth,
} from '../providerRuntime.js';

export type AgentSoftwareExecutionStatus =
  | 'implemented'
  | 'verified'
  | 'incomplete'
  | 'failed'
  | 'cancelled';

export interface AgentSoftwareExecutorInput {
  contract:
    SoftwareExecutionContract;

  host:
    SoftwareAgentToolHost;

  events:
    SoftwareRunEventSink;

  model:
    SoftwareAgentModelRoute;

  signal?:
    AbortSignal;

  /**
   * Evidence recovered from a durable workspace checkpoint.
   */
  initialEvidence?:
    SoftwareRunEvidence;

  /**
   * Tells the agent that the working tree already contains prior work
   * from this exact run.
   */
  resumedFromCheckpoint?:
    boolean;

  /**
 * Force another Agent turn even when the restored universal
 * implementation checkpoint is already implementation-complete.
 *
 * Used when the authoritative outer verifier has returned
 * new deterministic failure evidence that requires repair.
 */
forceContinueFromCheckpoint?:
  boolean;
  
  /**
   * Durable checkpoint callback.
   *
   * Called after evidence-affecting Xroga tool events.
   */
  checkpoint?: (
    evidence:
      SoftwareRunEvidence,
  ) =>
    Promise<void> |
    void;
}

export interface AgentSoftwareExecutorResult {
  status:
    AgentSoftwareExecutionStatus;

  evidence:
    SoftwareRunEvidence;

  blockers:
    string[];

  outputText:
    string;

  iterations:
    number;

  usage?:
    unknown;

  failureCode?:
    | 'AGENT_FAILED'
    | 'AGENT_ABORTED'
    | 'VERIFICATION_INCOMPLETE';

  failureMessage?:
    string;
}

function buildSoftwareContinuation(
  blockers:
    string[],

  verificationAuthority:
    SoftwareExecutionContract[
      'verificationAuthority'
    ],
): string {
  if (
    verificationAuthority ===
    'universal'
  ) {
    return `
The implementation phase is not complete yet.

Xroga's implementation completion gate reports:

${blockers.map((blocker) => `- ${blocker}`).join('\n')}

Continue working on the SAME project and SAME task.

Your responsibility is IMPLEMENTATION only.

Use the available Xroga project tools to:
- inspect the current workspace,
- diagnose what implementation work is still missing,
- make the smallest coherent code change,
- preserve correct existing work.

Do not attempt to produce the final verification verdict.
Do not invent test, browser, Preview, or deployment evidence.
The outer Xroga universal verifier owns deterministic verification after this implementation phase.

Do not merely explain the blockers.
Do not restart or regenerate unrelated project work.
`.trim();
  }

  return `
The software task is not verified yet.

Xroga's deterministic completion gate reports:

${blockers.map((blocker) => `- ${blocker}`).join('\n')}

Continue working on the SAME project and SAME task.

Use the available Xroga tools to inspect the actual evidence, diagnose the remaining problem, apply the smallest safe correction, rerun the applicable checks, and verify Preview when required.

Do not merely explain the blockers.
Do not claim completion until the tools produce the required evidence.
Do not restart or regenerate unrelated project work.

There is no arbitrary total build-time deadline and no fixed total verification-round limit. Continue while you can make real verifiable progress.
`.trim();
}

function buildInitialGoal(
  goal:
    string,

  resumed:
    boolean,

  verificationAuthority:
    SoftwareExecutionContract[
      'verificationAuthority'
    ],
): string {
  if (
    !resumed
  ) {
    return goal;
  }

  const recoveryInstruction =
    verificationAuthority ===
    'universal'
      ? `
The outer Xroga universal verifier owns final deterministic verification.

If this continuation contains verifier failure evidence, repair that exact evidence in the current workspace.

Do not rerun or manufacture final verification evidence inside Agent V2.
Return the repaired implementation to the outer verifier.
`.trim()
      : `
Rerun deterministic checks and Preview when their evidence is missing or invalidated.
`.trim();

  return `
${goal}

Xroga recovery context:

This is the SAME software task resumed from a durable Agent V2 checkpoint.

The current project files already include work produced earlier in this run.

Inspect the current workspace before changing anything.
Preserve correct existing checkpointed work.
Continue from the current state instead of regenerating the product from scratch.

${recoveryInstruction}
`.trim();
}

function nonConvergenceBlocker(
  stagnantContinuations:
    number,
): string {
  return (
    'Agent V2 stopped because ' +
    `${stagnantContinuations} consecutive verification continuation ` +
    `attempt${stagnantContinuations === 1 ? '' : 's'} produced no new ` +
    'verifiable project evidence. This is a convergence blocker, not a time limit.'
  );
}

/**
 * Any code mutation invalidates verification evidence produced for the
 * previous snapshot.
 *
 * Without this, the agent could:
 *
 * checks pass
 * → Preview passes
 * → edit a file
 * → reuse the old evidence
 * → incorrectly complete
 */
function invalidateVerificationAfterMutation(
  evidence:
    SoftwareRunEvidence,
): void {
  evidence.checks.splice(
    0,
    evidence.checks.length,
  );

  delete evidence.preview;
  delete evidence.commitSha;
  delete evidence.branch;
}

function isMutationEvent(
  type:
    SoftwareRunEvent[
      'type'
    ],
): boolean {
  return (
  type ===
    'file.created' ||
  type ===
    'file.updated' ||
  type ===
    'file.deleted' ||
  type ===
    'file.renamed'
);
}

function shouldCheckpointAfter(
  type:
    SoftwareRunEvent[
      'type'
    ],
): boolean {
  return (
    isMutationEvent(
      type,
    ) ||
    type ===
      'check.completed' ||
    type ===
      'preview.ready' ||
    type ===
      'preview.failed' ||
    type ===
      'browser.verification.completed' ||
    type ===
      'git.branch.created' ||
    type ===
      'git.commit.created'
  );
}

export class AgentSoftwareExecutor {
  async execute(
    input:
      AgentSoftwareExecutorInput,
  ): Promise<
    AgentSoftwareExecutorResult
  > {
    const {
      contract,
      host,
      events,
      model,
    } = input;

    assertSoftwareAgentModelRoute(
      model,
    );

    const evidence =
      input.initialEvidence
        ? structuredClone(
            input.initialEvidence,
          )
        : createAgentEvidence();

    let checkpointAuthorityFailure: unknown;
    let abortForCheckpointFailure: (() => void) | undefined;
    const checkpointSafely =
      async () => {
        if (checkpointAuthorityFailure) throw checkpointAuthorityFailure;
        if (
          !input.checkpoint
        ) {
          return;
        }

        try {
          await input.checkpoint(
            structuredClone(
              evidence,
            ),
          );
        } catch (
          error
        ) {
          if (['RUN_STATE_CONFLICT','RESOURCE_ACCESS_UNAVAILABLE'].includes((error as {code?:string})?.code ?? '')) {
            checkpointAuthorityFailure = error;
            abortForCheckpointFailure?.();
            throw error;
          }
          console.warn(
            '[software_agent_checkpoint_write_failed]',
            error instanceof
            Error
              ? error.message
              : String(
                  error,
                ),
          );
        }
      };

    /*
     * Tool events are the exact boundary where we know a real Xroga
     * operation has completed.
     *
     * Persist the resulting evidence/workspace before publishing the
     * event outward. A process dying immediately after the event can
     * therefore never leave the UI claiming work that was not durable.
     */
    const checkpointingEvents:
      SoftwareRunEventSink = {
      emit:
        async (
          event,
        ) => {
          if (
            isMutationEvent(
              event.type,
            )
          ) {
            invalidateVerificationAfterMutation(
              evidence,
            );
          }

          if (
            shouldCheckpointAfter(
              event.type,
            )
          ) {
            await checkpointSafely();
          }

          await events.emit(
            event,
          );
        },
    };

    const {
      tools,
      completionTool,
    } =
      createXrogaSoftwareTools({
        onSandboxAdmissionDenied:error=>{checkpointAuthorityFailure=error;abortForCheckpointFailure?.();},
        contract,
        host,

        events:
          checkpointingEvents,

        evidence,
      });

    const systemPrompt =
      buildSoftwareAgentPrompt(
        contract,
      );

    let toolStep = 0;
    // The SDK starts every tool call of one reply at once. Calls that touch the same file or tree (a write with a
    // read or another write) wait for the earlier one, in the model's order; independent calls still run together.
    // The only limit is live provider health, never a constant.
    const routeParts = typeof (model as { routeId?: unknown }).routeId === 'string' ? (model as { routeId: string }).routeId.split(':') : [];
    const healthModelId = routeParts[0] === 'xroga' ? routeParts[1] : undefined;
    const toolLock = new ToolResourceLock((load) =>
      adaptiveToolConcurrency(healthModelId ? getModelRuntimeHealth(healthModelId as never) : undefined, load));
    const registeredTools = [
      ...tools,
      completionTool,
    ].map((tool: any) => {
      const run = tool?.execute;
      if (typeof run !== 'function') return tool;
      return {
        ...tool,
        execute: async (...args: unknown[]) => {
          toolStep += 1;
          const arg = args[0];
          const keys = arg && typeof arg === 'object' ? Object.keys(arg as object).slice(0, 8) : [];
          console.log(
            `[software-agent-step] ${JSON.stringify({ step: toolStep, tool: String(tool?.name ?? 'unknown'), argKeys: keys })}`,
          );
          return toolLock.run(softwareToolClaims(String(tool?.name ?? ''), arg), () => run.apply(tool, args), input.signal);
        },
      };
    });

    const agent =
      model.model
        ? new Agent({
            model:
              model.model,

            systemPrompt,

            tools:
              registeredTools,

            // No iteration count: the run ends when the work is done, cancelled, or no longer progressing. Independent tool calls of one reply run together.
            // No Xroga ceiling: every independent call is dispatched at once; Zurelay and tool quotas apply backpressure downstream.
            maxParallelToolCalls: Number.MAX_SAFE_INTEGER,
          })
        : new Agent({
            providerId:
              model.providerId!,

            modelId:
              model.modelId!,

            ...(
              model.apiKey
                ? {
                    apiKey:
                      model.apiKey,
                  }
                : {}
            ),

            ...(
              model.baseUrl
                ? {
                    baseUrl:
                      model.baseUrl,
                  }
                : {}
            ),

            ...(
              model.headers
                ? {
                    headers:
                      model.headers,
                  }
                : {}
            ),

            systemPrompt,

            tools:
              registeredTools,

            // No iteration count: the run ends when the work is done, cancelled, or no longer progressing. Independent tool calls of one reply run together.
            // No Xroga ceiling: every independent call is dispatched at once; Zurelay and tool quotas apply backpressure downstream.
            maxParallelToolCalls: Number.MAX_SAFE_INTEGER,
          });

    let externallyAborted =
      input.signal
        ?.aborted ===
      true;
    abortForCheckpointFailure = () => { try { agent.abort('Software checkpoint authority was lost.'); } catch { /* The original authority error remains fatal. */ } };

    const abortFromCaller =
      () => {
        externallyAborted =
          true;

        try {
          agent.abort(
            'Xroga software-agent execution was cancelled by the caller.',
          );
        } catch {
          /*
           * Caller cancellation remains authoritative.
           */
        }
      };

    if (
      externallyAborted
    ) {
      return {
        status:
          'cancelled',

        evidence,

        blockers:
          [],

        outputText:
          '',

        iterations:
          0,

        failureCode:
          'AGENT_ABORTED',

        failureMessage:
          'The software-agent run was cancelled.',
      };
    }

    input.signal
      ?.addEventListener(
        'abort',
        abortFromCaller,
        {
          once:
            true,
        },
      );

    let outputText =
      '';

    let totalIterations =
      0;

    let usage:
      unknown;

   const completion =
  () =>
    evaluateSoftwareCompletion({
      previewRequirement:
        contract.preview,

      verificationAuthority:
        contract.verificationAuthority,

      evidence,

      requireSuccessfulChecks:
        contract
          .verificationAuthority ===
        'agent',

      requireRepositoryPersistence:
        contract
          .verificationAuthority ===
          'agent' &&
        contract.persistence ===
          'review_branch',
    });

const successfulStatus:
  AgentSoftwareExecutionStatus =
  contract
    .verificationAuthority ===
    'universal'
    ? 'implemented'
    : 'verified';

    const cancelledResult =
      (
        blockers:
          string[],
      ):
        AgentSoftwareExecutorResult => ({
        status:
          'cancelled',

        evidence,

        blockers,

        outputText,

        iterations:
          totalIterations,

        usage,

        failureCode:
          'AGENT_ABORTED',

        failureMessage:
          'The software-agent run was cancelled.',
      });

    const failedResult =
      (
        blockers:
          string[],

        message:
          string,
      ):
        AgentSoftwareExecutorResult => ({
        status:
          'failed',

        evidence,

        blockers,

        outputText,

        iterations:
          totalIterations,

        usage,

        failureCode:
          'AGENT_FAILED',

        failureMessage:
          message,
      });

    try {
      /*
       * A restored checkpoint may already contain complete deterministic
       * evidence. Do not spend another model turn simply to rediscover
       * that fact.
       */
      const restoredCompletion =
        completion();

      if (
        input
  .resumedFromCheckpoint &&
!input
  .forceContinueFromCheckpoint &&
restoredCompletion
  .complete
      ) {
        return {
         status:
  successfulStatus,

          evidence,

          blockers:
            [],

          outputText:
            '',

          iterations:
            0,
        };
      }

      let result =
        await agent.run(
          buildInitialGoal(
  contract.goal,

  input
    .resumedFromCheckpoint ===
    true,

  contract
    .verificationAuthority,
),
        );

      outputText =
        result.outputText ??
        '';
      if (checkpointAuthorityFailure) throw checkpointAuthorityFailure;

      totalIterations +=
        result.iterations ??
        0;

      usage =
        result.usage;

      let currentCompletion =
        completion();

      if (
        currentCompletion
          .complete
      ) {
        return {
         status:
  successfulStatus,

          evidence,

          blockers:
            [],

          outputText,

          iterations:
            totalIterations,

          usage,
        };
      }

      if (
        externallyAborted
      ) {
        return cancelledResult(
          currentCompletion
            .blockers,
        );
      }

      if (
        result.status ===
        'aborted'
      ) {
        return cancelledResult(
          currentCompletion
            .blockers,
        );
      }

      if (
        result.status ===
        'failed'
      ) {
        return failedResult(
          currentCompletion
            .blockers,

          result.error
            ?.message ??
            'The software agent failed.',
        );
      }

      const continuationTracker =
        new VerificationContinuationTracker({
          evidence,

          blockers:
            currentCompletion
              .blockers,
        });

      while (
        !currentCompletion
          .complete &&
        !externallyAborted
      ) {
        result =
          await agent.continue(
            buildSoftwareContinuation(
  currentCompletion
    .blockers,

  contract
    .verificationAuthority,
),
          );

        outputText =
          result.outputText ??
          outputText;
        if (checkpointAuthorityFailure) throw checkpointAuthorityFailure;

        totalIterations +=
          result.iterations ??
          0;

        usage =
          result.usage ??
          usage;

        currentCompletion =
          completion();

        if (
          currentCompletion
            .complete
        ) {
          return {
            status:
  successfulStatus,

            evidence,

            blockers:
              [],

            outputText,

            iterations:
              totalIterations,

            usage,
          };
        }

        if (
          externallyAborted
        ) {
          return cancelledResult(
            currentCompletion
              .blockers,
          );
        }

        if (
          result.status ===
          'aborted'
        ) {
          return cancelledResult(
            currentCompletion
              .blockers,
          );
        }

        if (
          result.status ===
          'failed'
        ) {
          return failedResult(
            currentCompletion
              .blockers,

            result.error
              ?.message ??
              'The software agent failed.',
          );
        }

        const observation =
          continuationTracker
            .observe({
              evidence,

              blockers:
                currentCompletion
                  .blockers,
            });

        if (
          observation
            .shouldStop
        ) {
          const blocker =
            nonConvergenceBlocker(
              observation
                .stagnantContinuations,
            );

          return {
            status:
              'incomplete',

            evidence,

            blockers: [
              ...currentCompletion
                .blockers,

              blocker,
            ],

            outputText,

            iterations:
              totalIterations,

            usage,

            failureCode:
              'VERIFICATION_INCOMPLETE',

            failureMessage:
              blocker,
          };
        }
      }

      currentCompletion =
        completion();

      if (
        externallyAborted
      ) {
        return cancelledResult(
          currentCompletion
            .blockers,
        );
      }

      if (
        currentCompletion
          .complete
      ) {
        return {
          status:
  successfulStatus,

          evidence,

          blockers:
            [],

          outputText,

          iterations:
            totalIterations,

          usage,
        };
      }

      return {
        status:
          'incomplete',

        evidence,

        blockers:
          currentCompletion
            .blockers,

        outputText,

        iterations:
          totalIterations,

        usage,

        failureCode:
          'VERIFICATION_INCOMPLETE',

        failureMessage:
          'The software agent stopped before Xroga verification proved the task complete.',
      };
    } catch (
      error
    ) {
      if (checkpointAuthorityFailure) throw checkpointAuthorityFailure;
      if (['RUN_STATE_CONFLICT','RESOURCE_ACCESS_UNAVAILABLE'].includes((error as {code?:string})?.code ?? '')) throw error;
      const currentCompletion =
        completion();

      if (
        currentCompletion
          .complete
      ) {
        return {
          status:
  successfulStatus,

          evidence,

          blockers:
            [],

          outputText,

          iterations:
            totalIterations,

          usage,
        };
      }

      if (
        externallyAborted
      ) {
        return cancelledResult(
          currentCompletion
            .blockers,
        );
      }

      return failedResult(
        currentCompletion
          .blockers,

        error instanceof
        Error
          ? error.message
          : 'The software agent failed unexpectedly.',
      );
    } finally {
      /*
       * Last best-effort evidence checkpoint even when the SDK/provider
       * exits between public tool events.
       */
      await checkpointSafely();

      input.signal
        ?.removeEventListener(
          'abort',
          abortFromCaller,
        );
    }
  }
}
