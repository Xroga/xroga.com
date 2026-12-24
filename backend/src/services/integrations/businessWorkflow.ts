/**
 * Split only explicit, independent connected-app requests. The original clause
 * is passed to tool discovery; provider data is never promoted into action
 * instructions. Ambiguous language remains on the normal single-task path.
 */
export interface BusinessWorkflowStep {
  kind: 'read' | 'action';
  request: string;
  dependsOnPrevious: boolean;
}

const READ_VERBS = /^(?:please\s+)?(?:find|search|list|show|check|look up|lookup|fetch|retrieve|read|summarize|inspect|review|get)\b/i;
const ACTION_VERBS = /^(?:please\s+)?(?:send|email|message|create|schedule|book|update|edit|delete|remove|cancel|publish|post|upload|invite|add|set|archive|reply|refund|transfer|pay|share)\b/i;
const NEXT_TASK = /(?:please\s+)?(?:find|search|list|show|check|look up|lookup|fetch|retrieve|read|summarize|inspect|review|get|send|email|message|create|schedule|book|update|edit|delete|remove|cancel|publish|post|upload|invite|add|set|archive|reply|refund|transfer|pay|share)\b/i;
const DEPENDENT_REFERENCE = /\b(?:them|those|these|it|that|their|each|every|all|found|matching|top\s+\d+|first\s+\d+|the results?|the (?:people|clients|leads|items|records|files|events|messages) (?:you|we) (?:found|created|listed)|from (?:that|the previous) (?:step|search))\b/i;

/** How many explicit app steps one message may chain. Each still has its own approval and cost check. */
export const MAX_WORKFLOW_STEPS = 25;

/**
 * The planner (an LLM) splits a request into app steps in any language. A step is used only when it is an unbroken piece of the
 * person's own message, so every name, value and target still comes from the person, never from the model.
 */
export function plannedWorkflowSteps(
  message: string,
  planned: ReadonlyArray<{ kind: 'read' | 'action'; request: string; usesPrevious?: boolean }> | null | undefined,
): BusinessWorkflowStep[] | null {
  if (!Array.isArray(planned) || planned.length < 2 || planned.length > MAX_WORKFLOW_STEPS) return null;
  const flat = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const whole = flat(message);
  const steps: BusinessWorkflowStep[] = [];
  for (const step of planned) {
    const request = step.request.replace(/\s+/g, ' ').trim().replace(/^[,.;:\s]+|[,.;:\s]+$/g, '');
    if (!request || !whole.includes(flat(request)) || (step.kind !== 'read' && step.kind !== 'action')) return null;
    steps.push({ kind: step.kind, request, dependsOnPrevious: steps.length > 0 && step.usesPrevious === true });
  }
  return steps;
}

export function splitExplicitBusinessWorkflow(message: string): BusinessWorkflowStep[] | null {
  const text = message.trim();
  // A request of any length may chain app steps; only the steps themselves decide.
  if (!text || /\b(?:web|internet)\s+(?:search|research)|\bsearch\s+(?:the\s+)?(?:web|internet)\b/i.test(text)) {
    return null;
  }

  const separator = new RegExp(`\\s*(?:;|\\n+)\\s*|\\s+(?:and then|then|and|also)\\s+(?=${NEXT_TASK.source})`, 'gi');
  const clauses = text.split(separator).map((item) => item.trim().replace(/^[,.;\s]+|[,.;\s]+$/g, ''));
  if (clauses.length < 2 || clauses.length > MAX_WORKFLOW_STEPS || clauses.some((item) => !item)) return null;

  const steps: BusinessWorkflowStep[] = [];
  for (const request of clauses) {
    const kind = ACTION_VERBS.test(request) ? 'action' : READ_VERBS.test(request) ? 'read' : null;
    if (!kind) return null;
    steps.push({
      kind,
      request,
      dependsOnPrevious: steps.length > 0 && DEPENDENT_REFERENCE.test(request),
    });
  }
  // Two explicit reads can also form a useful cross-app workflow. The same
  // durable checkpoints and per-read confirmation still apply to each step.
  return steps;
}
