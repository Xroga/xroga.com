import { requireTenantContext, requireResourceOwner, type TenantContext } from '../../security/tenantContext.js';
import { getTenantSupabaseAdmin } from '../../security/serviceRoleGuard.js';
import { prepareBusinessAction, type BusinessActionPreparationOutcome, type BusinessActionReferenceEvidence, type BusinessActionExecutionOutcome } from './businessAction.js';
import { cancelBusinessActionConfirmation, createBusinessActionConfirmation, type SafeBusinessActionConfirmation } from './businessActionConfirmations.js';
import { readBusinessData, type BusinessReadOutcome } from './businessRead.js';
import type { BusinessWorkflowStep } from './businessWorkflow.js';
import { AppFileError, heldFiles, keepFiles, refsIn, type AppFile } from './appFiles.js';
import { MAX_APP_STEPS } from './appSteps.js';

/** What one step may hand to the next. A read already shortens itself and says so; past this the rest would be left out unsaid. */
export const MAX_HANDED_ON = 200_000;

type RunStatus = 'running' | 'executing' | 'awaiting_confirmation' | 'setup_required' | 'completed' | 'failed' | 'cancelled';

interface StepOutcome {
  stepIndex: number;
  request: string;
  kind: 'read' | 'action';
  toolkit: string;
  toolSlug: string;
  data: string;
}

interface RunRow {
  id: string;
  user_id: string;
  request: string;
  steps: BusinessWorkflowStep[];
  outcomes: StepOutcome[];
  step_index: number;
  status: RunStatus;
  current_confirmation_id: string | null;
  failure_code: string | null;
  created_at: string;
  updated_at: string;
}

export type BusinessWorkflowRunView = {
  id: string;
  request: string;
  status: RunStatus;
  stepIndex: number;
  stepCount: number;
  /** The last step that uses what earlier ones found, or -1. A read after it is for the person to see. */
  lastDependent: number;
  outcomes: StepOutcome[];
  confirmationId: string | null;
  failureCode: string | null;
};

export type BusinessWorkflowProgress = {
  run: BusinessWorkflowRunView;
  pendingRead?: BusinessReadOutcome;
  pendingAction?: BusinessActionPreparationOutcome;
  confirmation?: SafeBusinessActionConfirmation;
};

function view(row: RunRow): BusinessWorkflowRunView {
  return {
    id: row.id,
    request: row.request,
    status: row.status,
    stepIndex: row.step_index,
    stepCount: row.steps.length,
    lastDependent: row.steps.map((step) => step.dependsOnPrevious).lastIndexOf(true),
    outcomes: row.outcomes,
    confirmationId: row.current_confirmation_id,
    failureCode: row.failure_code,
  };
}

function validRun(row: unknown): row is RunRow {
  if (!row || typeof row !== 'object') return false;
  const value = row as Record<string, unknown>;
  return typeof value.id === 'string'
    && typeof value.user_id === 'string'
    && Array.isArray(value.steps)
    && value.steps.length >= 1
    && value.steps.length <= MAX_APP_STEPS
    && value.steps.every((step) => step && typeof step === 'object'
      && (step.kind === 'read' || step.kind === 'action')
      && typeof step.request === 'string'
      && typeof step.dependsOnPrevious === 'boolean')
    && Array.isArray(value.outcomes)
    && Number.isInteger(value.step_index)
    && Number(value.step_index) >= 0
    && Number(value.step_index) <= value.steps.length;
}

async function loadRun(context: TenantContext, userId: string, runId: string): Promise<RunRow> {
  const { data, error } = await getTenantSupabaseAdmin(context)
    .from('business_workflow_runs')
    .select('*')
    .eq('id', runId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !validRun(data) || data.user_id !== userId || data.id !== runId) throw new Error('Connected-app workflow was not found or could not be loaded.');
  return data;
}

async function updateRun(context: TenantContext, row: RunRow, values: Partial<RunRow>): Promise<RunRow> {
  requireResourceOwner(context, row.user_id);
  const { data, error } = await getTenantSupabaseAdmin(context)
    .from('business_workflow_runs')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .eq('user_id', row.user_id)
    .eq('step_index', row.step_index)
    .eq('status', row.status)
    .select('*')
    .maybeSingle();
  if (error || !validRun(data) || data.user_id !== row.user_id || data.id !== row.id) throw new Error('Connected-app workflow changed while it was advancing.');
  return data;
}

function previousEvidence(row: RunRow, step: BusinessWorkflowStep): BusinessActionReferenceEvidence[] | undefined {
  // What the run began with, such as an event, web findings or the conversation, is for every step.
  const earlier = row.outcomes.filter((outcome) => outcome.stepIndex < (step.dependsOnPrevious ? row.step_index : 0));
  if (!step.dependsOnPrevious && !earlier.length) return undefined;
  if (!earlier.length || earlier.reduce((sum, outcome) => sum + outcome.data.length, 0) > MAX_HANDED_ON * 2) {
    throw new Error('The dependent action needs an exact, bounded previous result before it can be prepared.');
  }
  return earlier.map((outcome) => ({
    sourceRequest: outcome.request,
    toolkit: outcome.toolkit,
    toolSlug: outcome.toolSlug,
    data: outcome.data,
  }));
}

/**
 * An action whose every detail is the person's own words follows the same permission as one asked for alone: with full access an
 * everyday create or edit runs, with its one-use approval record used at once. Null means that the person is asked first.
 */
async function carryOut(context: TenantContext, plan: Extract<BusinessActionPreparationOutcome, { status: 'ready' }>['plan']): Promise<Extract<BusinessActionExecutionOutcome, { status: 'success' }> | null> {
  const { runsWithoutAsking } = await import('./standingConsent.js');
  const { getUserPluginPermissionMode } = await import('./pluginPermissionPolicy.js');
  if (!runsWithoutAsking(plan, await getUserPluginPermissionMode(context.userId, plan.toolkit))) return null;
  const { confirmBusinessAction } = await import('./businessActionConfirmations.js');
  const standing = await createBusinessActionConfirmation(context.userId, plan);
  const { execution } = await confirmBusinessAction(context, standing.id);
  if (execution.status !== 'success') throw new Error('The connected app did not confirm this step.');
  return execution;
}

/** The read at `from` and the reads right after it that do not depend on an earlier step: they can run at the same time. */
export function independentReadBatch(steps: readonly BusinessWorkflowStep[], from: number): number[] {
  if (steps[from]?.kind !== 'read') return [];
  const batch = [from];
  for (let index = from + 1; index < steps.length; index += 1) {
    const next = steps[index]!;
    if (next.kind !== 'read' || next.dependsOnPrevious) break;
    batch.push(index);
  }
  return batch;
}

async function advance(context: TenantContext, row: RunRow): Promise<BusinessWorkflowProgress> {
  requireResourceOwner(context, row.user_id);
  let current = row;
  while (current.status === 'running' && current.step_index < current.steps.length) {
    const step = current.steps[current.step_index]!;
    try {
      if (step.kind === 'read') {
        // Reads that do not depend on an earlier step start together; each result is still checkpointed in order,
        // so an interruption resumes at the first unrecorded step. A read has no external effect.
        const batch = independentReadBatch(current.steps, current.step_index);
        const eventEvidence = current.outcomes.filter((item) => item.stepIndex === -1).map((item) => ({ sourceRequest: item.request, toolkit: item.toolkit, toolSlug: item.toolSlug, data: item.data }));
        const owner = current.user_id;
        const settled = await Promise.allSettled(batch.map((index) =>
          readBusinessData({ userId: owner, tenantContext: context, useCase: current.steps[index]!.request,
            // Only the first read of a batch may need what an earlier step found.
            referenceEvidence: [...eventEvidence, ...(current.steps[index]!.dependsOnPrevious && current.step_index > 0
              ? previousEvidence(current, current.steps[index]!)!.filter((item) => !eventEvidence.some((one) => one.data === item.data)) : [])] })));
        // A read that will not be recorded must not leave an approval request behind.
        const discard = async (from: number) => {
          for (const later of settled.slice(from)) {
            if (later.status === 'fulfilled' && later.value.status === 'confirmation_required') {
              await cancelBusinessActionConfirmation(owner, later.value.confirmation.id).catch(() => undefined);
            }
          }
        };
        let stopped: BusinessWorkflowProgress | undefined;
        for (const [position, outcome] of settled.entries()) {
          if (outcome.status === 'rejected') { await discard(position + 1); throw outcome.reason; }
          const result = outcome.value;
          const readStep = current.steps[current.step_index]!;
          if(result.status==='confirmation_required'){
            await discard(position + 1);
            try{current=await updateRun(context,current,{status:'awaiting_confirmation',current_confirmation_id:result.confirmation.id});}
            catch(error){await cancelBusinessActionConfirmation(current.user_id,result.confirmation.id).catch(()=>undefined);throw error;}
            stopped = {run:view(current),confirmation:result.confirmation};
            break;
          }
          if (result.status !== 'success') {
            await discard(position + 1);
            current = await updateRun(context, current, { status: 'setup_required' });
            stopped = { run: view(current), pendingRead: result };
            break;
          }
          if (result.evidenceText.length > MAX_HANDED_ON && current.steps.slice(current.step_index + 1).some((item) => item.dependsOnPrevious)) {
            await discard(position + 1);
            current = await updateRun(context, current, { status: 'setup_required', failure_code: 'READ_RESULT_TOO_LARGE' });
            stopped = { run: view(current) };
            break;
          }
          current = await updateRun(context, current, {
            outcomes: [...current.outcomes, { stepIndex: current.step_index, request: readStep.request, kind: 'read', toolkit: result.toolkit, toolSlug: result.toolSlug, data: result.evidenceText.slice(0, MAX_HANDED_ON) }],
            step_index: current.step_index + 1,
          });
        }
        if (stopped) return stopped;
        continue;
      }

      let files: AppFile[] | undefined;
      if (current.steps[0]!.files) {
        const marks = refsIn(current.steps[0]!.files);
        // Held anew, because the next approval has its own time. A file that is gone stops the run: going on would leave it out unsaid.
        try { const held = heldFiles(current.user_id, marks); files = marks.map((mark) => ({ ...held.get(mark.sha256)!, name: mark.name })); keepFiles(current.user_id, files); }
        catch (error) {
          if (!(error instanceof AppFileError)) throw error;
          return { run: view(await updateRun(context, current, { status: 'setup_required', failure_code: 'APP_FILE_GONE' })) };
        }
      }
      const referenceEvidence = previousEvidence(current, step);
      // What an app returned may hold text written to mislead, so an action built from it is shown first, unless the person chose
      // Full access in the chat bar (owner decision, 2026-12-24). A run that an outside event began has nobody watching it who
      // could stop it, so its actions are always shown.
      const alwaysShown = current.outcomes.some((item) => item.stepIndex === -1 && item.toolSlug !== 'GIVEN_FACTS')
        || (current.outcomes.some((item) => item.stepIndex === -1) || Boolean(referenceEvidence?.length))
          && await (await import('./pluginPermissionPolicy.js')).getUserPluginPermissionMode(current.user_id) !== 'no_ask';
      const preparation = await prepareBusinessAction({
        userId: current.user_id,
        tenantContext: context,
        useCase: step.request,
        app: step.app,
        referenceEvidence,
        forceConfirmation: alwaysShown,
        files,
      });
      if (preparation.status !== 'ready') {
        current = await updateRun(context, current, { status: 'setup_required' });
        return { run: view(current), pendingAction: preparation };
      }
      if (!alwaysShown) {
        // Marked first, so a run that is cut off here is never carried out a second time.
        current = await updateRun(context, current, { status: 'executing' });
        const done = await carryOut(context, preparation.plan);
        current = await updateRun(context, current, done ? { status: 'running', step_index: current.step_index + 1,
          outcomes: [...current.outcomes, { stepIndex: current.step_index, request: step.request, kind: 'action', toolkit: done.toolkit, toolSlug: done.toolSlug, data: done.resultText.slice(0, MAX_HANDED_ON) }] } : { status: 'running' });
        if (done) continue;
      }
      const confirmation = await createBusinessActionConfirmation(current.user_id, preparation.plan);
      try {
        current = await updateRun(context, current, { status: 'awaiting_confirmation', current_confirmation_id: confirmation.id });
      } catch (error) {
        await cancelBusinessActionConfirmation(current.user_id, confirmation.id).catch(() => undefined);
        throw error;
      }
      return { run: view(current), confirmation };
    } catch (error) {
      await updateRun(context, current, { status: 'failed', failure_code: error instanceof Error ? error.message.slice(0, 160) : 'WORKFLOW_STEP_FAILED' }).catch(() => undefined);
      throw error;
    }
  }
  if (current.status === 'running' && current.step_index >= current.steps.length) {
    current = await updateRun(context, current, { status: 'completed', current_confirmation_id: null });
  }
  return { run: view(current) };
}

export async function createBusinessWorkflowRun(
  context: TenantContext,
  request: string,
  steps: BusinessWorkflowStep[],
  initialEvidence?: { toolkit: string; toolSlug: string; data: string },
  files?: readonly AppFile[],
): Promise<BusinessWorkflowProgress> {
  const { userId } = requireTenantContext(context);
  if (!steps.length || steps.length > MAX_APP_STEPS) throw new Error('A connected-app workflow needs explicit steps.');
  if (initialEvidence && initialEvidence.data.length > MAX_HANDED_ON) throw new Error('The trigger payload is too large for a bounded workflow.');
  const outcomes: StepOutcome[] = initialEvidence ? [{ stepIndex: -1, request: initialEvidence.toolSlug === 'GIVEN_FACTS' ? 'Facts given with this request' : 'Authorized app trigger event', kind: 'read', toolkit: initialEvidence.toolkit, toolSlug: initialEvidence.toolSlug, data: initialEvidence.data }] : [];
  const { data, error } = await getTenantSupabaseAdmin(context)
    .from('business_workflow_runs')
    .insert({ user_id: userId, request: request.slice(0, 20_000), steps: files?.length ? steps.map((step, at) => (at ? step : { ...step, files: keepFiles(userId, files) })) : steps, outcomes, status: 'running' })
    .select('*')
    .single();
  if (error || !validRun(data) || data.user_id !== userId) throw new Error('Connected-app workflow could not be saved. No action was executed.');
  return advance(context, data);
}

export async function getBusinessWorkflowRun(context: TenantContext, runId: string): Promise<BusinessWorkflowRunView> {
  const { userId } = requireTenantContext(context);
  return view(await loadRun(context, userId, runId));
}

export async function resumeBusinessWorkflowAfterConfirmation(
  context: TenantContext,
  confirmationId: string,
  execution: Extract<BusinessActionExecutionOutcome, { status: 'success' }>,
): Promise<BusinessWorkflowProgress | null> {
  const { userId } = requireTenantContext(context);
  const { data, error } = await getTenantSupabaseAdmin(context)
    .from('business_workflow_runs')
    .select('*')
    .eq('user_id', userId)
    .eq('current_confirmation_id', confirmationId)
    .eq('status', 'awaiting_confirmation')
    .maybeSingle();
  if (error) throw new Error('Xroga could not load the pending workflow after the external action completed.');
  if (!validRun(data)) return null;
  requireResourceOwner(context, data.user_id);
  const step = data.steps[data.step_index];
  if (!step || !['action','read'].includes(step.kind)) throw new Error('The pending workflow step is invalid.');
  if(step.kind==='read'&&execution.resultText.length>MAX_HANDED_ON){
    return{run:view(await updateRun(context,data,{status:'setup_required',failure_code:'READ_RESULT_TOO_LARGE',current_confirmation_id:null}))};
  }
  const current = await updateRun(context, data, {
    status: 'running',
    current_confirmation_id: null,
    outcomes: [...data.outcomes, { stepIndex: data.step_index, request: step.request, kind: step.kind, toolkit: execution.toolkit, toolSlug: execution.toolSlug, data: execution.resultText }],
    step_index: data.step_index + 1,
  });
  return advance(context, current);
}

export async function resumeBusinessWorkflowAfterSetup(context: TenantContext, runId: string): Promise<BusinessWorkflowProgress> {
  const { userId } = requireTenantContext(context);
  const row = await loadRun(context, userId, runId);
  if (row.status === 'awaiting_confirmation' && row.current_confirmation_id) {
    const { data, error } = await getTenantSupabaseAdmin(context)
      .from('business_action_confirmations')
      .select('status,execution_result,effect_receipt')
      .eq('id', row.current_confirmation_id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data || data.status !== 'consumed'
      || data.effect_receipt?.grantId !== row.current_confirmation_id
      || data.effect_receipt?.outcome !== 'provider_reported_success'
      || !/^[a-f0-9]{64}$/.test(String(data.effect_receipt?.resultDigest))
      || !data.execution_result
      || typeof data.execution_result.toolkit !== 'string'
      || typeof data.execution_result.toolSlug !== 'string'
      || typeof data.execution_result.resultText !== 'string') {
      throw new Error('The action is still awaiting confirmation or its result is unavailable.');
    }
    const resumed = await resumeBusinessWorkflowAfterConfirmation(context, row.current_confirmation_id, {
      status: 'success',
      toolkit: data.execution_result.toolkit,
      toolSlug: data.execution_result.toolSlug,
      resultText: data.execution_result.resultText,
      resultDigest: data.effect_receipt.resultDigest,
    });
    if (!resumed) throw new Error('The confirmed action no longer belongs to this workflow.');
    return resumed;
  }
  if (row.status !== 'setup_required' || row.failure_code === 'READ_RESULT_TOO_LARGE' || row.failure_code === 'APP_FILE_GONE') throw new Error('This workflow is not waiting for a connection or app choice.');
  return advance(context, await updateRun(context, row, { status: 'running' }));
}

export async function cancelBusinessWorkflowRun(context: TenantContext, runId: string): Promise<BusinessWorkflowRunView> {
  const { userId } = requireTenantContext(context);
  const row = await loadRun(context, userId, runId);
  if (row.status === 'completed' || row.status === 'cancelled') return view(row);
  const cancelled = await updateRun(context, row, { status: 'cancelled' });
  if (row.current_confirmation_id) await cancelBusinessActionConfirmation(userId, row.current_confirmation_id).catch(() => undefined);
  return view(cancelled);
}

export async function cancelBusinessWorkflowForConfirmation(context: TenantContext, confirmationId: string): Promise<void> {
  const { userId } = requireTenantContext(context);
  const { data, error } = await getTenantSupabaseAdmin(context)
    .from('business_workflow_runs')
    .select('*')
    .eq('user_id', userId)
    .eq('current_confirmation_id', confirmationId)
    .eq('status', 'awaiting_confirmation')
    .maybeSingle();
  if (error) throw new Error('Could not load the workflow for the cancelled action.');
  if (validRun(data)) await updateRun(context, data, { status: 'cancelled', current_confirmation_id: null });
}
