import { resolveStartEffort, type ReasoningEffort } from './reasoningPolicy.js';

/**
 * How hard a build starts: none unless the request's own wording asks for more (explicit effort, full capability on a
 * substantial task, plainly advanced work), see reasoningPolicy.ts. A failed step moves up by the shared two-failure ladder.
 */
export function buildEffort(request: { prompt?: string; complexity?: string; isUpdate?: boolean }): ReasoningEffort {
  return resolveStartEffort(request.prompt).effort;
}
