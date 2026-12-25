import type { SemanticRequestPlan } from './api';

/**
 * Resolve the backend semantic contract to one execution lane.
 *
 * The GoalContract is the canonical execution authority. The top-level
 * dispatch is a transport projection, so a transient disagreement must never
 * send a software/Preview contract to the connected-app chat lane.
 */
export function requiresSoftwareExecution(plan: SemanticRequestPlan): boolean {
  if (plan.dispatch === 'blocked') return false;

  return plan.dispatch === 'build'
    || plan.goalContract.previewRequirement === 'REQUIRED'
    || plan.goalContract.requiredCapabilities.includes('software.implement');
}

/**
 * With a computer connected the lead reads each message at the same time as the first call. It is let go when somebody else does
 * the whole job: only work on the computer or in the browser, and something built together with an app, stay with it.
 */
export function leadIsFree(plan: SemanticRequestPlan): boolean {
  return !plan.goalContract.requiredCapabilities.includes('computer.use') && !needsTeam(plan);
}

/**
 * Whether the lead has begun something that must not be left half done. A web job handed to the browser is not that yet: the
 * lead can hand one over before the first call has decided, and a plain question about a price then spent minutes in the
 * person's browser although the first call had said "search" (live, 2026-12-25). The decision that comes in still counts.
 */
export function leadHasActed(step: { kind?: string }): boolean {
  return step.kind !== 'browser';
}

/**
 * One message that needs several specialists goes to the lead (RFC-003): something built and a connected app. Work in the
 * person's apps alone, however many steps, files or public facts it takes, is done by the server in one go: through the lead
 * every app job was planned, searched for and written up on its own, and two of them took 1 min 43 s (live, 2026-12-24).
 */
export function needsTeam(plan: SemanticRequestPlan): boolean {
  const needed = plan.goalContract.requiredCapabilities;
  return needed.includes('software.implement') && needed.some(capability => capability.startsWith('business.'));
}

/** Something built, an app and facts from the public web: the facts are found first, then the lead uses them. */
export function searchesThenActs(plan: SemanticRequestPlan): boolean {
  const needed = plan.goalContract.requiredCapabilities;
  return needsTeam(plan) && needed.includes('business.action') && needed.some(capability => capability.startsWith('research.'));
}

/**
 * A plan that is "blocked" without saying what is missing is a planner's doubt, not a limit: it is answered like any
 * other message. Only a named reason (no computer connected, a sign-in that is needed) may turn a request away.
 */
export function withoutEmptyRefusal(plan: SemanticRequestPlan): SemanticRequestPlan {
  return plan.dispatch === 'blocked' && !plan.blockers.length ? { ...plan, dispatch: 'chat' } : plan;
}
