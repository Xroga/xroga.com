/**
 * A build that is finished, live and only waiting for the owner to approve its copy to GitHub is a finished build with
 * one decision left, not a failed one. It is never called fully shipped: nothing was written to GitHub.
 */
export const GITHUB_PENDING = 'GitHub push did not complete';

export function awaitingPublication(state: { pending: boolean; buildOk: boolean; liveVerified: boolean; blockers: readonly string[] }): boolean {
  return state.pending && state.buildOk && state.liveVerified && state.blockers.every(blocker => blocker === GITHUB_PENDING);
}
