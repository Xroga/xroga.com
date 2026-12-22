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

/** Something to build and nothing else: no connected app and nothing on the person's computer, so the builder takes it. */
export function onlyBuild(plan: SemanticRequestPlan): boolean {
  return requiresSoftwareExecution(plan) && !needsTeam(plan) && !plan.goalContract.requiredCapabilities.includes('computer.use');
}

/** An answer in words alone, asked for while a computer is connected: no worker has to look first. */
export function onlyWords(plan: SemanticRequestPlan): boolean {
  return plan.dispatch === 'chat' && plan.goalContract.requiredCapabilities.every(capability => capability !== 'computer.use' && capability !== 'software.implement' && !capability.startsWith('business.'));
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
