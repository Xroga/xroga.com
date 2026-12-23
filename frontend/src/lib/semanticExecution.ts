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
 * the whole job: only work on the computer or in the browser, and jobs of several steps in their apps, stay with it.
 */
export function leadIsFree(plan: SemanticRequestPlan, hasAttachments = false): boolean {
  const needed = plan.goalContract.requiredCapabilities;
  if (needed.includes('computer.use')) return false;
  if (hasAttachments && needed.some(capability => capability.startsWith('business.'))) return false;
  // Public facts are found first, and then the lead starts again with them.
  return searchesThenActs(plan) || !needsTeam(plan);
}

/**
 * One message that needs several specialists goes to the lead (RFC-003): something built and a connected app, or reading in
 * an app and then acting there. The planner already decided what is needed, so this costs no extra model call.
 */
export function needsTeam(plan: SemanticRequestPlan): boolean {
  const needed = plan.goalContract.requiredCapabilities;
  const apps = needed.filter(capability => capability.startsWith('business.'));
  return apps.length > 1 || (needed.includes('software.implement') && apps.length > 0);
}

/** Something to do in a connected app with facts from the public web: the facts are found first, then the lead uses them. */
export function searchesThenActs(plan: SemanticRequestPlan): boolean {
  const needed = plan.goalContract.requiredCapabilities;
  return needed.includes('business.action') && needed.some(capability => capability.startsWith('research.'));
}

/**
 * A plan that is "blocked" without saying what is missing is a planner's doubt, not a limit: it is answered like any
 * other message. Only a named reason (no computer connected, a sign-in that is needed) may turn a request away.
 */
export function withoutEmptyRefusal(plan: SemanticRequestPlan): SemanticRequestPlan {
  return plan.dispatch === 'blocked' && !plan.blockers.length ? { ...plan, dispatch: 'chat' } : plan;
}
