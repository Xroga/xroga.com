/**
 * The enabled universal path — the one that actually writes files.
 *
 * Everything before this was inert. The planner could describe a build and the shadow
 * observer could compare decisions, but no request ever reached generation through it.
 * §M17 calls this critical for a reason: a routing boolean that changes nothing is not a
 * rollout, it is a flag.
 *
 * The rule that shapes the whole module is about *when falling back is allowed*.
 *
 * Before anything is written, falling back to the legacy pipeline is safe — nothing has
 * happened, and the legacy path is the one serving production. But it is only safe when
 * legacy would build the *same kind of product*. A Rust CLI that fails during universal
 * planning must not fall back to a pipeline whose vocabulary tops out at four web
 * scaffolds, because the fallback would succeed and produce a website. Silent success with
 * the wrong artefact is the exact failure this whole command exists to remove, and a
 * fallback is the easiest place to reintroduce it.
 *
 * After the first mutation, fallback is forbidden outright. Half a Rust crate plus a
 * legacy static site is not a product, and a run that switched paths mid-write leaves a
 * repository nobody can reason about.
 *
 * So `canFallBack` is a function with a reason, not a boolean, and the reason is recorded.
 */
import type {
  BuildContract,
} from './buildContract.js';

import type {
  BuildStrategyMemory,
} from '../ai/buildStrategyMemory.js';
import { buildFileTrail, type ProjectFile } from '../ai/patches.js';
import { planUniversalRun, runValidationPlan, mayClaimVerified, type UniversalRunPlan, type ValidationRunner } from './universalFlow.js';
import { deriveSecurityControls, securityRoutingRequirement, type SecurityControl } from './securityControls.js';
import { compileAcceptanceCriteria } from './acceptanceCompiler.js';
import { mayWrite, routeProject, type UniversalAgentFlags } from '../config/universalAgentFlags.js';
import { detectComposition } from './runtime/registry.js';
import type { Owner, UniversalStore } from './universalPersistence.js';
import {
  runImplementationAsCanonicalTask,
  runPublishAsCanonicalTask,
  runRepairAsCanonicalTask,
  runReviewAsCanonicalTask,
  runValidationAsCanonicalTask,
} from './universalCanonicalTasks.js';
import type { CanonicalExecutionState, ExecutableTaskNode, ExecutionStateStore } from '../ai/executionRuntime.js';
import type { ModelId } from '../ai/models.js';
import {
  browserGateBlockerReason,
  browserVerificationSummary,
  type WebGateResult,
} from './webVerificationGate.js';
import type { InspectBuild } from '../ai/buildInspection.js';
import type { ArtifactBrowserVerification } from '../ai/engineeringArtifact.js';

export const UNIVERSAL_EXECUTION_SCHEMA_VERSION = '1.0.0' as const;

export type ExecutionPhase =
  | 'routing' | 'spec' | 'architecture' | 'security' | 'planning'
  | 'implementation' | 'validation' | 'repair' | 'review' | 'commit' | 'complete';

export type ExecutionOutcome =
  | 'completed'
  | 'refused'
  | 'blocked'
  | 'failed'
  | 'fell_back_to_legacy'
  | 'not_selected';

export interface ExecutionEvidenceRecord {
  readonly phase: ExecutionPhase;
  readonly statement: string;
  readonly detail: string;
}

export type UniversalPublicationStatus =
  | 'not_requested'
  | 'succeeded'
  | 'blocked'
  | 'failed';

export interface UniversalPublicationResult {
  readonly requested:
    boolean;

  readonly status:
    UniversalPublicationStatus;

  readonly commitSha:
    string | null;

  readonly reason:
    string | null;
}

export interface UniversalExecutionResult {
  readonly outcome: ExecutionOutcome;
  readonly phaseReached: ExecutionPhase;
  readonly plan: UniversalRunPlan | null;
  readonly securityControls: readonly SecurityControl[];
  readonly files: readonly ProjectFile[];
  readonly commitSha: string | null;
  readonly publication?:
  UniversalPublicationResult;
  readonly evidence: readonly ExecutionEvidenceRecord[];
  readonly blockers: readonly string[];
  /** True once anything has been written. After this, no fallback is permitted. */
  readonly mutationBegan: boolean;
  readonly verified: boolean;
  readonly reason: string;
  /**
   * Bounded browser evidence, when a browser gate ran or explicitly declined to.
   *
   * Absent on runs with no browser surface at all. Present — carrying `not_checked` and the
   * reason — whenever the gate was consulted, because "we could not look" is a fact the user
   * needs, and dropping it here is what let the artifact stay silent about it.
   */
  readonly browserVerification?: ArtifactBrowserVerification;
}

/** What the caller supplies to actually do the work. Keeps this module free of I/O. */
export interface ExecutionAdapters {
  /** Produces the file set for the plan. The model implementation step. */
  readonly implement: (input: {
    plan: UniversalRunPlan;
    securityControls: readonly SecurityControl[];
    existingFiles: readonly ProjectFile[];
    signal?: AbortSignal;
  }) => Promise<readonly ProjectFile[]>;
  /** Runs one validation command under isolation. */
  readonly runValidation: ValidationRunner;
  /** Reviews the complete diff. Returns findings; a non-empty critical list blocks. */
  readonly review: (files: readonly ProjectFile[]) => Promise<{ approved: boolean; findings: readonly string[] }>;
 /**
 * Optional remote publication adapter.
 *
 * Building, verification, persistence and Preview do not require
 * a GitHub repository.
 */
readonly commit?: (
  files:
    readonly ProjectFile[],

  message:
    string,
) => Promise<{
  commitSha:
    string;
}>;
  /** Optional bounded repair between validation attempts. */
  readonly repair?: (input: { plan: UniversalRunPlan; failures: readonly string[]; files: readonly ProjectFile[] }) => Promise<readonly ProjectFile[] | null>;
  /** Looks for weak places and unsafe packages this run brings in. What it finds gets one repair and never undoes a passing build. */
  readonly inspect?: InspectBuild;
  /**
   * Optional browser verification for web projects.
   *
   * Optional because the check cannot run everywhere — no sandbox, no browser, or a project
   * that declares no way to serve itself. An absent adapter yields `not_checked`, which is a
   * gap in evidence and never a pass. See `webVerificationGate`.
   */
  readonly browserVerify?: (input: {
    files: readonly ProjectFile[];
    buildPassed: boolean;
    testsPassed: boolean | null;
    signal?: AbortSignal;
  }) => Promise<WebGateResult>;
}

/**
 * Whether a failed universal run may hand off to legacy.
 *
 * Two conditions, and the second is the one that is easy to miss. Nothing may have been
 * written — obviously. And legacy must be capable of the same product: its vocabulary is
 * `static`, `nextjs`, `expo`, `chrome` and `electron`, so it can only serve a request whose
 * surfaces are genuinely web or mobile. For anything else, falling back does not fail — it
 * succeeds at building the wrong thing, which is worse.
 */
export function canFallBack(input: {
  mutationBegan: boolean;
  surfaces: readonly string[];
}): { allowed: boolean; reason: string } {
  if (input.mutationBegan) {
    return {
      allowed: false,
      reason:
        'files have already been written by the universal path; switching to legacy now would leave a ' +
        'repository half-built by two different pipelines',
    };
  }
  if (!input.surfaces.length) {
    return {
      allowed: false,
      reason:
        'no surface was determined, so there is no way to tell whether legacy would build the same kind of ' +
        'product; falling back here is how an unfamiliar request becomes a website',
    };
  }

  // Everything the legacy scaffolds can actually produce.
  const legacyCapable = new Set(['web_frontend', 'documentation_site', 'browser_extension', 'mobile_app', 'desktop_app']);
  const unsupported = input.surfaces.filter((surface) => !legacyCapable.has(surface));
  if (unsupported.length) {
    return {
      allowed: false,
      reason:
        `the legacy pipeline cannot build ${unsupported.join(', ')} — its vocabulary is static, nextjs, expo, ` +
        'chrome and electron, so a fallback would succeed at building the wrong product rather than fail',
    };
  }
  return { allowed: true, reason: 'nothing has been written and legacy can build these surfaces' };
}

/**
 * Runs a request through the universal path.
 *
 * Phases are recorded as they complete, so a failure reports how far it got. That matters
 * more than it sounds: "failed" tells nobody whether a repository was touched, and
 * `phaseReached` plus `mutationBegan` together answer it exactly.
 */
export async function executeUniversalRun(input: {
  prompt: string;
  buildContract?: BuildContract | null;
  owner: Owner;
  runId: string;
  existingFiles?: readonly ProjectFile[];
  flags?: UniversalAgentFlags;
  /** Set only by trusted server code for a run bound to an owned AI Product Builder project. */
  builderBound?: boolean;
  adapters: ExecutionAdapters;
  store?: UniversalStore;
  commitMessage?: string;
  /**
   * Where the canonical task graph is persisted.
   *
   * Optional so existing callers and tests are unchanged; an in-memory store is used when
   * absent, which still enforces the scheduler's completion rule but does not survive the
   * process. Production passes the durable store.
   */
  executionStore?: ExecutionStateStore;
  /** Routing actually chosen for implementation, recorded on the canonical task. */
  implementationRouting?: {
    selectedModel: ModelId | null;
    provider: string | null;
    fallbackModels: readonly ModelId[];
  };
  /**
   * Routing chosen for review, recorded on the review task.
   *
   * Separate from implementation because §46 prefers a different model for review when a
   * healthy alternative exists — recording them from one field would make it impossible to
   * tell afterwards whether the reviewer was actually independent.
   */
  reviewRouting?: {
    selectedModel: ModelId | null;
    provider: string | null;
  };

  learningMemory?:
    BuildStrategyMemory;

  signal?: AbortSignal;
}): Promise<UniversalExecutionResult> {
    const evidence:
    ExecutionEvidenceRecord[] =
    [];

  const existingFiles =
    input.existingFiles ??
    [];

  let mutationBegan =
    false;

  const planFor = (
    files:
      readonly ProjectFile[],
  ) =>
    planUniversalRun({
      prompt:
        input.prompt,

      files,

      projectId:
        input.owner.projectId,

      runId:
        input.runId,

      buildContract:
        input.buildContract ??
        null,

      learningMemory:
        input.learningMemory,
    });

  const record = (phase: ExecutionPhase, statement: string, detail: string) =>
    evidence.push({ phase, statement, detail });

  // Hoisted above `fail` on purpose: every failure path from the browser gate onward then
  // carries the browser evidence automatically, instead of each call site having to remember
  // to pass it. Forgetting one would silently drop the evidence for exactly the runs where a
  // user most needs it.
  let browserGate: WebGateResult | null = null;

  const fail = (
    outcome: ExecutionOutcome,
    phase: ExecutionPhase,
    reason: string,
    plan: UniversalRunPlan | null,
    blockers: readonly string[] = [],
    files: readonly ProjectFile[] = [],
  ): UniversalExecutionResult => ({
    outcome, phaseReached: phase, plan, securityControls: [], files,
    commitSha: null, evidence, blockers, mutationBegan, verified: false, reason,
    ...(browserGate ? { browserVerification: browserVerificationSummary(browserGate) } : {}),
  });

  // ── Routing ────────────────────────────────────────────────────────────────
  const decision = routeProject(input.owner.projectId, input.flags, { builderBound: input.builderBound === true });
  record('routing', 'routing decision', decision.reason);

  if (!mayWrite(decision)) {
    return {
      outcome: 'not_selected', phaseReached: 'routing', plan: null, securityControls: [],
      files: [], commitSha: null, evidence, blockers: [], mutationBegan: false, verified: false,
      reason: `the universal path may not write for this project: ${decision.reason}`,
    };
  }

  // ── Spec and architecture ──────────────────────────────────────────────────
    const plan =
    planFor(
      existingFiles,
    );
  record('spec', 'product surfaces determined', plan.spec.surfaces.map((s) => String(s.surface)).join(', ') || 'none');
  record('architecture', 'architecture selected', plan.summary);

  await input.store?.saveSpec(input.owner, plan.spec, input.runId);
  await input.store?.savePlan(input.owner, plan.architecture, null, input.runId);

  if (plan.status === 'refused_no_surface') {
    // Refusing is a correct outcome, and the fallback check is what stops it becoming a
    // website by another route.
    const fallback = canFallBack({ mutationBegan, surfaces: [] });
    record('architecture', 'refused', fallback.reason);
    return fail('refused', 'architecture', plan.blockers[0] ?? 'no surface could be determined', plan, plan.blockers);
  }

  // ── Security ───────────────────────────────────────────────────────────────
  const securityControls = deriveSecurityControls({ spec: plan.spec, plan: plan.architecture });
  const securityRouting = securityRoutingRequirement(securityControls);
  record('security', `${securityControls.length} control(s) derived`, securityRouting.reason);

  const acceptance = compileAcceptanceCriteria({ spec: plan.spec, plan: plan.architecture });
  record('planning', `${acceptance.length} acceptance criteria compiled`, acceptance.map((c) => c.id).join(', '));

  if (plan.status === 'blocked_no_adapter') {
    return fail('blocked', 'planning', plan.blockers[0] ?? 'no adapter can build this', plan, plan.blockers);
  }

  // ── Implementation ─────────────────────────────────────────────────────────
  // Executed as a canonical persisted task rather than as a direct adapter call. The
  // adapter still does the work — this is a migration of *where* it runs, not of what it
  // does — but the scheduler now owns the completion decision, so implementation cannot be
  // recorded as done unless it produced a usable file set and evidence bound to it.
  //
  // The throw is preserved deliberately. The catch below already decides between a legacy
  // fallback and outright failure, and changing that here would turn a runtime migration
  // into a behaviour change.
  let files: readonly ProjectFile[];
  let implementationTask: ExecutableTaskNode | null = null;
  // The canonical state the implementation task ran in. Validation appends to it so the
  // run has one task graph; two states would make the record claim two runs happened.
  let implementationState: CanonicalExecutionState | null = null;
  try {
    const canonical = await runImplementationAsCanonicalTask({
      projectId: input.owner.projectId,
      runId: input.runId,
      existingFiles,
      task: {
        objective: `Implement ${plan.spec.title}`,
        selectedModel: input.implementationRouting?.selectedModel ?? null,
        provider: input.implementationRouting?.provider ?? null,
        fallbackModels: input.implementationRouting?.fallbackModels ?? [],
        contextReferences: [
          'product specification',
          'architecture plan',
          `${securityControls.length} security control(s)`,
          `${existingFiles.length} existing file(s)`,
        ],
        allowedFiles: existingFiles.map((file) => file.path),
      },
      implement: () => input.adapters.implement({ plan, securityControls, existingFiles, signal: input.signal }),
      store: input.executionStore,
      signal: input.signal,
    });
    files = canonical.files;
    implementationTask = canonical.task;
    implementationState = canonical.state;
  } catch (error) {
    // Still before any write, so a fallback is at least conceivable — but only if legacy
    // could build the same product.
    const surfaces = plan.spec.surfaces.map((declaration) => String(declaration.surface));
    const fallback = canFallBack({ mutationBegan, surfaces });
    const implementationCode = (error as { code?: unknown })?.code;
    const isBoundedGenerationFailure = implementationCode === 'SOFTWARE_IMPLEMENTATION_FAILED' ||
      implementationCode === 'INCREMENTAL_IMPLEMENTATION_FAILED';
    const safeFailureReasons = Array.isArray((error as { safeReasons?: unknown }).safeReasons)
      ? (error as { safeReasons: unknown[] }).safeReasons.filter((item): item is string => typeof item === 'string').slice(0, 2)
      : [];
    const operatorDetail = error instanceof Error ? error.message : String(error);
    console.warn('[universal_implementation_failed]', JSON.stringify({
      runId: input.runId,
      code: typeof implementationCode === 'string' ? implementationCode : 'UNKNOWN',
      detail: operatorDetail,
      fallbackAllowed: fallback.allowed,
    }));
    const publicReason = isBoundedGenerationFailure
      ? `Implementation could not complete${safeFailureReasons.length ? `: ${safeFailureReasons.join('; ')}` : ''}. ` +
        'Your project was preserved and no repository changes were published.'
      : fallback.allowed
        ? 'Implementation could not complete. Your project was preserved.'
        : fallback.reason;
    record('implementation', 'implementation failed', publicReason);
    return fail(
      fallback.allowed ? 'fell_back_to_legacy' : 'failed',
      'implementation',
      publicReason,
      plan,
    );
  }

  if (!files.length) {
    return fail('failed', 'implementation', 'the implementation step produced no files', plan);
  }

  /*
   * A model tool call is not evidence that the project changed. In particular, writing
   * byte-identical content can populate Agent V2's attempted-write evidence while leaving
   * the canonical workspace unchanged. Letting that snapshot continue would validate the
   * previous product and report those old checks as proof of the newly requested product.
   *
   * Compare the two canonical snapshots here, at the system-owned truth boundary. Give the
   * same Agent/run/checkpoint one bounded opportunity to repair the no-op, then fail
   * truthfully before any validation, Preview, review or publication can inherit evidence
   * from the old project.
   */
  let implementationTrail = buildFileTrail(
    [...existingFiles],
    [...files],
  );

  if (implementationTrail.length === 0 && input.adapters.repair) {
    const noOpFailure =
      'Implementation produced no project changes. Apply the requested product changes to the current workspace.';

    record('implementation', 'implementation produced no project changes', noOpFailure);

    const repairOutcome = implementationState
      ? await runRepairAsCanonicalTask({
          state: implementationState,
          objective: 'Apply the requested implementation after a no-op result',
          selectedModel: input.implementationRouting?.selectedModel ?? null,
          provider: input.implementationRouting?.provider ?? null,
          failureCount: 1,
          repair: () => input.adapters.repair!({ plan, failures: [noOpFailure], files }),
          store: input.executionStore,
          signal: input.signal,
        })
      : {
          files: await input.adapters.repair({ plan, failures: [noOpFailure], files }),
          task: null,
        };

    if (repairOutcome.files) {
      files = repairOutcome.files;
      implementationTrail = buildFileTrail(
        [...existingFiles],
        [...files],
      );

      if (implementationTrail.length > 0) {
        record(
          'repair',
          'no-op implementation repaired',
          `${implementationTrail.length} real project change(s) produced`,
        );
      }
    }
  }

  if (implementationTrail.length === 0) {
    return fail(
      'failed',
      'implementation',
      'Implementation did not change the project. The existing project was preserved, and its old checks were not accepted as proof of this request.',
      plan,
      ['No project changes were produced.'],
      files,
    );
  }

  record(
    'implementation',
    'project snapshot prepared',
    `${files.length} total file(s) available for validation`,
  );
  // States plainly that implementation ran as a canonical task, and names the evidence the
  // scheduler required before it would complete. Provider/model identity remains on the
  // private task record; evidence is user-visible and must preserve the Black Hole boundary.
  if (implementationTask) {
    record(
      'implementation',
      `canonical task ${implementationTask.id} completed`,
      `role=implementation attempts=${implementationTask.attempts} ` +
        `evidence=${implementationTask.evidence.map((item) => item.identifier ?? item.kind).join(', ')}`,
    );
  }

  // From here the composition is derived from what was actually generated rather than from
  // the plan, because the plan is a prediction and the files are a fact.
  const composition = detectComposition(files);
  // Zero components is stated as its own fact rather than as an empty detail string.
  // Production run `68cd1d4f` recorded `components detected in generated files` with an
  // empty detail and then failed at validation reporting "nothing was executed" — which
  // sent diagnosis to the sandbox when the real cause was three phases earlier, in a
  // manifest path that matched no adapter. An empty list and a list nobody printed look
  // identical in a log; only one of them is a failure.
  record(
    'implementation',
    composition.components.length
      ? 'components detected in generated files'
      : 'no runtime component could be detected in the generated files',
    composition.components.length
      ? composition.components.map((component) => `${component.root || '.'}=${component.adapterId}`).join(', ')
      : `${files.length} file(s) generated but no adapter recognised a manifest among them: ` +
        `${files.map((file) => file.path).slice(0, 12).join(', ')}`,
  );

  // ── Validation, with bounded repair ────────────────────────────────────────
    const validationPlan =
    planFor(
      files,
    );
  // Validation runs as a canonical task on the same state the implementation task is
  // recorded in, so the run has one task graph rather than two. The sandbox's exit codes
  // remain the only verdict — §19 puts executable verification above model confidence, and
  // the validation task carries no model at all, which makes a model-driven pass
  // structurally unavailable rather than merely discouraged.
  const canonicalValidation = implementationState
    ? await runValidationAsCanonicalTask({
        state: implementationState,
        objective: `Validate ${plan.spec.title}`,
        validate: () => runValidationPlan(validationPlan, input.adapters.runValidation, files),
        store: input.executionStore,
        signal: input.signal,
      })
    : null;
  let report = canonicalValidation
    ? canonicalValidation.report
    : await runValidationPlan(validationPlan, input.adapters.runValidation, files);
  record('validation', `tier ${report.tierReached}`, report.blocker ?? `${report.executed.length} command(s) ran`);
  if (canonicalValidation) {
    record(
      'validation',
      `canonical task ${canonicalValidation.task.id} ${canonicalValidation.task.status}`,
      `${canonicalValidation.records.length} command record(s) persisted with exit codes`,
    );
  }

  if (!report.passed && input.adapters.repair) {
    const failures = report.failures.map((failure) => {
      const command = [failure.validation.command.command, ...failure.validation.command.args].join(' ');
      const output = `${failure.stderr}\n${failure.stdout}`.trim().replace(/\s+/g, ' ');
      // Setup chatter is at the beginning and actionable compiler/test diagnostics are at
      // the end. Preserve enough tail for the repairer to see the actual assertion, import,
      // path and line instead of only a package-download progress bar.
      const actionable = output.length > 4_000 ? `… ${output.slice(-4_000)}` : output;
      return `${command}: ${actionable}`;
    });
    // Repair as a canonical task. Bounded by the node's retry policy rather than by a
    // counter here, so a model that is not converging stops instead of burning budget.
    const repairOutcome = implementationState
      ? await runRepairAsCanonicalTask({
          state: implementationState,
          objective: `Repair ${failures.length} validation failure(s)`,
          selectedModel: input.implementationRouting?.selectedModel ?? null,
          provider: input.implementationRouting?.provider ?? null,
          failureCount: failures.length,
          repair: () => input.adapters.repair!({ plan: validationPlan, failures, files }),
          store: input.executionStore,
          signal: input.signal,
        })
      : { files: await input.adapters.repair({ plan: validationPlan, failures, files }), task: null };
    const repaired = repairOutcome.files;
    if (repaired) {
      files = repaired;
      record('repair', 'bounded repair applied', `${failures.length} failure(s) addressed`);
const rerunPlan =
        planFor(
          files,
        );      // §9 requires the repair to rerun the validation it was given. Deterministic
      // revalidation is what decides whether the repair worked — not the model's belief
      // that it fixed the failure.
      report = implementationState
        ? (
            await runValidationAsCanonicalTask({
              state: implementationState,
              objective: `Revalidate after repair`,
              validate: () => runValidationPlan(rerunPlan, input.adapters.runValidation, files),
              store: input.executionStore,
              signal: input.signal,
            })
          ).report
        : await runValidationPlan(rerunPlan, input.adapters.runValidation, files);
      record('validation', `revalidation tier ${report.tierReached}`, report.blocker ?? 'revalidated after repair');
    }
  }

  if (!report.passed) {
    return fail('failed', 'validation', report.blocker ?? 'validation failed', validationPlan,
      report.blocker ? [report.blocker] : [], files);
  }

  // ── What the commands do not show: weak places and unsafe packages ──────────
  if (input.adapters.inspect) {
    const inspect = () => input.adapters.inspect!(files, existingFiles).catch(() => null);
    const found = await inspect();
    if (found) record('validation', `security inspection: ${found.problems.length} problem(s)`, [...found.problems, ...found.notes].join(' ').slice(0, 2_000) || 'nothing found');
    if (found?.problems.length && input.adapters.repair) {
      const kept = { files, report };
      const repairOutcome = implementationState
        ? await runRepairAsCanonicalTask({
            state: implementationState,
            objective: `Repair ${found.problems.length} security problem(s)`,
            selectedModel: input.implementationRouting?.selectedModel ?? null,
            provider: input.implementationRouting?.provider ?? null,
            failureCount: found.problems.length,
            repair: () => input.adapters.repair!({ plan: validationPlan, failures: found.problems, files }),
            store: input.executionStore,
            signal: input.signal,
          })
        : { files: await input.adapters.repair({ plan: validationPlan, failures: found.problems, files }), task: null };
      if (repairOutcome.files) {
        files = repairOutcome.files;
        report = await runValidationPlan(planFor(files), input.adapters.runValidation, files);
        if (report.passed) {
          const left = await inspect();
          record('repair', 'security repair applied', left?.problems.length ? `still open: ${left.problems.join(' ').slice(0, 2_000)}` : 'the problems found are closed');
        } else {
          ({ files, report } = kept);
          record('repair', 'security repair undone', `it broke the build, so the working version was kept; still open: ${found.problems.join(' ').slice(0, 1_500)}`);
        }
      }
    }
  }

  // ── Browser verification, feeding the same bounded repair ──────────────────
  //
  // This is the gate that stops a web project being called verified because it compiled. It
  // runs *after* deterministic validation passes, because a project that does not build cannot
  // be served and its browser evidence would be a pile of correlated noise.
  //
  // A failure here goes into the same `input.adapters.repair` the validation failures use, and
  // is followed by a fresh browser check — never the pre-repair verdict, which describes code
  // that no longer exists. Retries stay bounded by the canonical task's own policy; no counter
  // is introduced here, because the scheduler owns that.
  if (input.adapters.browserVerify) {
    browserGate = await input.adapters.browserVerify({
      files,
      buildPassed: report.passed,
      testsPassed: report.executed.some((entry) => /test/i.test(entry.validation.command.purpose))
        ? !report.failures.some((entry) => /test/i.test(entry.validation.command.purpose))
        : null,
      signal: input.signal,
    });
    record(
      'validation',
      `browser verification ${browserGate.status}`,
      browserGate.blocker ?? browserGate.notCheckedReason ?? 'browser checks passed',
    );

    if (browserGate.status === 'failed' && input.adapters.repair) {
      // The exact observations — stacks, failing URLs, the missing selector — not a summary.
      // A repairer told "browser validation failed" changes something plausible; one told
      // `TypeError: cart.map is not a function at src/Cart.tsx:42` changes the line that threw.
      const browserFailures = browserGate.evidenceForRepair
        ? [browserGate.evidenceForRepair]
        : [browserGate.blocker ?? 'browser verification failed'];
      const repairOutcome = implementationState
        ? await runRepairAsCanonicalTask({
            state: implementationState,
            objective: `Repair browser verification failure`,
            selectedModel: input.implementationRouting?.selectedModel ?? null,
            provider: input.implementationRouting?.provider ?? null,
            failureCount: browserFailures.length,
            repair: () => input.adapters.repair!({ plan: validationPlan, failures: browserFailures, files }),
            store: input.executionStore,
            signal: input.signal,
          })
        : { files: await input.adapters.repair({ plan: validationPlan, failures: browserFailures, files }), task: null };

      if (repairOutcome.files) {
        files = repairOutcome.files;
        record('repair', 'browser repair applied', `${browserFailures.length} browser failure(s) addressed`);

        // Deterministic validation first — a browser fix that breaks the build is not a fix.
const rerunPlan =
        planFor(
          files,
        );        report = await runValidationPlan(rerunPlan, input.adapters.runValidation, files);
        record('validation', `revalidation after browser repair`, report.blocker ?? 'revalidated');

        if (report.passed) {
          // Fresh browser evidence for the repaired file set. Reusing the pre-repair verdict
          // here would let changed code inherit a verdict about code that no longer exists.
          browserGate = await input.adapters.browserVerify({
            files,
            buildPassed: report.passed,
            testsPassed: null,
            signal: input.signal,
          });
          record(
            'validation',
            `browser re-verification ${browserGate.status}`,
            browserGate.blocker ?? 'browser checks passed after repair',
          );
        }
      }
    }

    if (!report.passed) {
      return fail('failed', 'validation', report.blocker ?? 'validation failed after browser repair',
        validationPlan, report.blocker ? [report.blocker] : [], files);
    }
    if (browserGate.status === 'failed') {
      return fail('blocked', 'validation', browserGate.blocker ?? 'browser verification failed',
        validationPlan, browserGate.verdict?.findings.map((finding) => finding.summary) ?? [], files);
    }
  }

  // A required-but-unexecuted browser check does not stop the run here, and deliberately so:
  // the work is real, it passed every deterministic check, and discarding it would help nobody.
  // What it must never do is reach the end of this function and be called verified. That is
  // enforced at the claim below, not by an early return.

  // ── Review over the complete diff ──────────────────────────────────────────
  const review = implementationState
    ? await runReviewAsCanonicalTask({
        state: implementationState,
        objective: `Review the complete diff for ${plan.spec.title}`,
        selectedModel: input.reviewRouting?.selectedModel ?? null,
        provider: input.reviewRouting?.provider ?? null,
        review: () => input.adapters.review(files),
        store: input.executionStore,
        signal: input.signal,
      })
    : await input.adapters.review(files);
  record('review', review.approved ? 'review approved' : 'review found blocking issues',
    review.findings.join('; ') || 'no findings');

  if (
    !review.approved
  ) {
    return fail(
      'failed',
      'review',
      `review blocked the change: ${review.findings.join('; ')}`,
      validationPlan,
      review.findings,
      files,
    );
  }

  /*
 * Final verification belongs to the verified project itself.
 *
 * Publication below may succeed, fail, be blocked, or not be
 * requested at all without changing this verification verdict.
 */
const claim =
  mayClaimVerified(
    validationPlan,
    report,
  );

const browserBlocker =
  browserGate
    ? browserGateBlockerReason(
        browserGate,
      )
    : null;

const verified =
  claim.verified &&
  browserBlocker ===
    null;

const finalFileTrail =
  buildFileTrail(
    [
      ...existingFiles,
    ],

    [
      ...files,
    ],
  );

record(
  'implementation',

  `${finalFileTrail.length} file(s) changed`,

  finalFileTrail
    .map(
      (
        entry,
      ) =>
        entry.path,
    )
    .slice(
      0,
      20,
    )
    .join(
      ', ',
    ) ||
    'no content changes',
);

/*
 * The universal engine has now produced the canonical current
 * workspace.
 *
 * Remote publication is deliberately handled separately below.
 */
mutationBegan =
  true;

/*
 * Publication is a delivery operation, not a prerequisite for a
 * successful Xroga build.
 *
 * Existing tests that call executeUniversalRun directly without a
 * BuildContract keep their historical behavior: supplying a commit
 * adapter means publication is requested.
 *
 * Production always supplies a BuildContract, so its explicit
 * publicationRequirement is authoritative.
 */
const publicationRequested =
  input.buildContract
    ? input
        .buildContract
        .delivery
        .publicationRequirement ===
      'REQUESTED'
    : Boolean(
        input.adapters.commit,
      );

let commitSha:
  string | null =
  null;

let publication:
  UniversalPublicationResult = {
  requested:
    publicationRequested,

  status:
    publicationRequested
      ? 'blocked'
      : 'not_requested',

  commitSha:
    null,

  reason:
    publicationRequested
      ? 'Publication was requested but has not completed.'
      : null,
};

if (
  publicationRequested
) {
  if (
    !input.adapters
      .commit
  ) {
    const publicationReason =
      'GitHub publication was requested, but no authorized publication adapter is available.';

    publication = {
      requested:
        true,

      status:
        'blocked',

      commitSha:
        null,

      reason:
        publicationReason,
    };

    record(
      'commit',
      'publication blocked',
      publicationReason,
    );
  } else {
    const message =
      input.commitMessage ??
      `feat: ${plan.spec.title}`;

    try {
      const published =
        implementationState
          ? await runPublishAsCanonicalTask({
              state:
                implementationState,

              objective:
                `Publish ${finalFileTrail.length} changed file(s) in a ${files.length}-file project snapshot`,

              repository:
                input.owner
                  .projectId,

              baseBranch:
                implementationState
                  .selectedBranch,

              startingCommitSha:
                implementationState
                  .startingCommitSha,

              publish:
                () =>
                  input.adapters
                    .commit!(
                      files,
                      message,
                    ),

              store:
                input.executionStore,

              signal:
                input.signal,
            })
          : {
              ...(
                await input.adapters
                  .commit(
                    files,
                    message,
                  )
              ),

              task:
                null,
            };

      commitSha =
        published.commitSha;

      publication = {
        requested:
          true,

        status:
          'succeeded',

        commitSha,

        reason:
          null,
      };

      record(
        'commit',
        'exact commit produced',
        commitSha,
      );
    } catch (
      error
    ) {
      const publicationReason =
        error instanceof
          Error
          ? error.message
          : String(
              error,
            );

      publication = {
        requested:
          true,

        status:
          'failed',

        commitSha:
          null,

        reason:
          publicationReason,
      };

      record(
        'commit',
        'publication failed',
        publicationReason,
      );
    }
  }
} else {
  record(
    'commit',
    'publication not requested',
    'The verified project remains saved in Xroga without remote repository publication.',
  );
}

record(
  'complete',
  'verification claim',
  browserBlocker ??
    claim.reason,
);

  return {
    outcome: 'completed', phaseReached: 'complete', plan: validationPlan, securityControls,
files,
commitSha,
publication,
evidence,
    // The commit is preserved and reported, but it is reported *unverified* with the exact
    // reason. `artifactStatusFor` turns `completed` + `verified: false` into a **blocked**
    // artifact, so the user sees the work that exists and the evidence that is missing —
    // never a verified badge over an unobserved page.
    blockers: browserBlocker ? [browserBlocker] : [],
    mutationBegan: true,
    // The claim comes from the evidence, not from having reached the end of the function.
    verified,
    reason: browserBlocker ?? claim.reason,
    ...(browserGate ? { browserVerification: browserVerificationSummary(browserGate) } : {}),
  };
}

/**
 * A resumed run's starting point.
 *
 * §M17 requires an interrupted universal run to resume universally rather than restarting
 * under legacy. Once a commit exists the run mutated the repository, and handing it to a
 * different pipeline would mean two engines editing one tree with different assumptions.
 */
export function resumePolicy(previous: {
  mutationBegan: boolean;
  commitSha: string | null;
  phaseReached: ExecutionPhase;
}): { resumeUniversally: boolean; reason: string } {
  if (previous.mutationBegan || previous.commitSha) {
    return {
      resumeUniversally: true,
      reason: 'the run already wrote to the repository; it must continue on the path that started it',
    };
  }
  if (previous.phaseReached === 'routing') {
    return { resumeUniversally: false, reason: 'the run never got past routing, so either path may take it' };
  }
  return {
    resumeUniversally: true,
    reason: `the run reached ${previous.phaseReached} with a universal spec and plan; resuming elsewhere would discard them`,
  };
}
