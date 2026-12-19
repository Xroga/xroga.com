/**
 * The one reasoning-effort policy for Normal Chat, Builder and Computer Agent (owner policy V14 + V15).
 *
 *   NEW TASK -> none -> (2 genuine failed attempts) -> high -> (2 genuine failed attempts) -> max
 *   verified completion -> the next independent task starts again at none.
 *
 * Effort belongs to one task/run. Nothing here is global, and nothing here makes a model call: the start level is read
 * from the request text (explicit wording and structural complexity) and the level after that only moves on recorded
 * outcomes. Provider, network, permission, credential and tool-availability problems are not reasoning failures, since
 * more thinking cannot fix them.
 *
 * This is a pure module. The callers that already hold per-task state (the builder loop's repair rounds, the Computer
 * Agent's turn list, the pipeline's repair counter) pass what happened and receive the effort for the next request.
 */

export type ReasoningEffort = 'none' | 'high' | 'max';

const ORDER: Record<ReasoningEffort, number> = { none: 0, high: 1, max: 2 };
export const higherEffort = (a: ReasoningEffort, b: ReasoningEffort): ReasoningEffort => (ORDER[a] >= ORDER[b] ? a : b);

/** Two genuine failed attempts at a level move the task to the next one. */
export const FAILURES_PER_LEVEL = 2;

export type StartReason =
  | 'default'
  | 'explicit_effort'
  | 'explicit_capability'
  | 'explicit_complexity';

export type EscalationReason = StartReason | 'non_failure_threshold' | 'high_failure_threshold' | 'repeated_refinement';

export interface StartDecision { effort: ReasoningEffort; reason: StartReason }

// ── Start level, from the request alone ───────────────────────────────────────────────────────────────────────────────

const EXPLICIT_MAX = /\b(?:(?:full|maximum|max|highest|absolute)[\s-]+(?:max(?:imum)?[\s-]+)?(?:effort|reasoning|thinking)|max(?:imum)?[\s-]+(?:effort|reasoning|thinking)|(?:use|with)\s+(?:your\s+)?max(?:imum)?\s+(?:effort|reasoning|thinking|power))\b/i;
const EXPLICIT_HIGH = /\b(?:full\s+)?high[\s-]+(?:effort|reasoning|thinking)\b|\bhigh\s+effort\b/i;
const FULL_CAPABILITY = /\b(?:(?:your|my|the)\s+)?full\s+(?:potential|power|capabilit(?:y|ies))\b|\ball\s+(?:of\s+)?(?:your\s+|the\s+)?(?:relevant\s+)?(?:capabilities|tools\s+and\s+(?:features|agents)|tools,\s*(?:skills|agents)|features\s+and\s+capabilities)\b|\buse\s+all\s+(?:relevant\s+|available\s+)?(?:tools|capabilities|agents)\b/i;
const KEEP_FAST = /\b(?:keep\s+it\s+(?:fast|quick|short|simple)|(?:quick|fast)(?:ly)?\s+(?:answer|reply|response|fix|one|question|check)|just\s+(?:a\s+)?quick|simple\s+(?:answer|reply|question|one|response)|in\s+a\s+(?:sentence|word|line))\b/i;

/** Wording that says the work is advanced. Each pattern counts once; a request needs two to start at high on its own. */
const ADVANCED: readonly RegExp[] = [
  /\b(?:highly\s+)?advanced\b/i,
  /\bpremium\b/i,
  /\bsophisticated\b/i,
  /\b(?:complex|complicated|intricate)\b/i,
  /\b(?:difficult|hard)\s+(?:to\s+(?:find|reproduce)|bug|problem|issue)\b|\bdifficult\b/i,
  /\bintermittent\b|\bflaky\b|\brace\s+condition\b/i,
  /\bmulti[\s-](?:service|module|tenant|region|system|step)\b|\bmany\s+(?:services|dependencies|modules)\b/i,
  /\bdistributed\b|\bmicroservices?\b/i,
  /\broot[\s-]cause\b|\bdeep\s+(?:analysis|dive|investigation)\b/i,
  /\b(?:complex|rich|advanced|sophisticated|smooth|cinematic)\s+(?:animations?|transitions?|interactions?|motion)\b|\banimations?\s+and\s+interactions?\b/i,
  /\b3d\b[^.\n]{0,40}\b(?:scene|world|animation|game|engine)\b|\bwebgl\b|\bthree\.?js\b/i,
  /\b(?:production[\s-]grade|enterprise[\s-]grade|mission[\s-]critical)\b/i,
  /\bmigration\b[^.\n]{0,60}\b(?:multiple|several|related|systems?)\b/i,
  /\bend[\s-]to[\s-]end\b[^.\n]{0,60}\b(?:platform|system|application|app)\b/i,
];
const EXCEPTIONAL = /\b(?:exceptionally|extremely|insanely|incredibly|enormously)\s+(?:complex|complicated|difficult|hard|advanced)\b|\b(?:most|maximally)\s+(?:complex|advanced|difficult)\b|\binterdependent\b|\bhigh[\s-]uncertainty\b|\bdefeated\s+(?:previous|earlier|all)\b/i;

const SUBSTANTIAL_CHARS = 120;

/**
 * How demanding the task itself is, read from its structure and not from adjectives: how many separate requirements it
 * lists, and how many different technical concerns (people and permissions, live data, stored state, outside systems,
 * several data sources, existing code to fit into) it spans. Requirements alone (a long list of cards and charts) stay
 * routine; it is the breadth across concerns that makes a task architectural. No model call is made.
 */
const CONCERNS: readonly RegExp[] = [
  /\b(?:auth(?:entication|orization|enticated)?|log-?in|roles?|permissions?|multi[\s-]?tenant|sso|oauth)\b/i,
  /\b(?:real[\s-]?time|websockets?|live\s+(?:updates?|data)|streaming|push\s+notifications?)\b/i,
  /\b(?:persist\w*|database|schema|migrations?|stored\s+state|offline|sync(?:hroni[sz]ation)?)\b/i,
  /\b(?:integrat\w+|api\s+keys?|webhooks?|third[\s-]party|several\s+(?:data\s+)?sources|multiple\s+(?:data\s+)?sources|payments?)\b/i,
  /\b(?:existing\s+(?:backend|codebase|code|project|system|app)|our\s+(?:backend|codebase|api))\b/i,
  /\b(?:export|import|pdf|csv|xlsx)\b/i,
  /\b(?:concurren\w+|race\s+conditions?|distributed|queues?|scal(?:e|ing|able)|high\s+availability)\b/i,
  /\b(?:security|encrypt\w*|compliance|audit\s+log|gdpr)\b/i,
];
const HIGH_SCORE = 4;
const EXCEPTIONAL_SCORE = 8;
function structuralComplexity(text: string): number {
  if (text.length < SUBSTANTIAL_CHARS) return 0;
  const concerns = CONCERNS.reduce((n, pattern) => n + (pattern.test(text) ? 1 : 0), 0);
  const items = text.split(/[,;]|\band\b|\n|\u2022|\s-\s/i).filter((part) => part.trim().length > 8).length;
  // Breadth across concerns carries the score; a long list of items only adds a little, and a single concern adds nothing.
  return concerns >= 3 ? concerns + Math.min(3, Math.floor(items / 4)) : 0;
}

const advancedHits = (text: string): number => ADVANCED.reduce((n, pattern) => n + (pattern.test(text) ? 1 : 0), 0);

/**
 * The level a new task starts at. No model call, no topic word list: explicit effort wording wins, then "full potential"
 * on a substantial request, then wording that plainly describes advanced or exceptional work, otherwise none.
 */
export function resolveStartEffort(prompt: string | undefined | null): StartDecision {
  const text = String(prompt ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { effort: 'none', reason: 'default' };
  if (EXPLICIT_MAX.test(text)) return { effort: 'max', reason: 'explicit_effort' };
  if (EXPLICIT_HIGH.test(text)) return { effort: 'high', reason: 'explicit_effort' };
  // Owner decision 2026-12-19: the words used to describe a task ("advanced", "premium") never set the level. What sets it is
  // the task itself (structural complexity below), or the person plainly asking for full effort, which they are free to do.
  const keepFast = KEEP_FAST.test(text);
  if (FULL_CAPABILITY.test(text) && !keepFast && text.length >= SUBSTANTIAL_CHARS) return { effort: 'max', reason: 'explicit_capability' };
  if (keepFast) return { effort: 'none', reason: 'default' };
  const complexity = structuralComplexity(text);
  if (complexity >= EXCEPTIONAL_SCORE) return { effort: 'max', reason: 'explicit_complexity' };
  if (complexity >= HIGH_SCORE) return { effort: 'high', reason: 'explicit_complexity' };
  return { effort: 'none', reason: 'default' };
}

// ── What counts as a failed attempt ───────────────────────────────────────────────────────────────────────────────────

/** `reasoning` is the only kind that counts. Every other kind is infrastructure, access or a still-running job. */
export type FailureKind = 'reasoning' | 'provider' | 'network' | 'permission' | 'credential' | 'tool_unavailable' | 'user_input' | 'running';

const INFRA: ReadonlyArray<[FailureKind, RegExp]> = [
  ['network', /\b(?:ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|socket hang up|network (?:error|is unreachable)|net::ERR_|timed? ?out|timeout|temporarily unavailable|DNS)\b/i],
  ['provider', /\b(?:50[0-4]|429)\b|\b(?:rate[\s-]limit|too many requests|service unavailable|bad gateway|overloaded|provider (?:error|outage|unavailable)|upstream)\b/i],
  ['permission', /\b(?:EACCES|EPERM|permission denied|access is denied|not permitted|forbidden|403|not authori[sz]ed|approval (?:required|denied)|blocked by (?:policy|the user))\b/i],
  ['credential', /\b(?:401|unauthori[sz]ed|invalid (?:api[\s-]?key|token|credentials?)|missing (?:api[\s-]?key|token|credentials?)|not signed in|sign[\s-]?in required|authentication required|login required)\b/i],
  ['tool_unavailable', /\b(?:not connected|is not installed|command not found|is not recognized as|no such (?:tool|connector)|connector (?:is )?(?:disabled|unavailable)|helper is not running|computer connection is unavailable)\b/i],
  ['user_input', /\b(?:needs? (?:your|the user'?s?) (?:input|answer|decision)|waiting for the user|missing required input)\b/i],
  ['running', /\b(?:still running|in progress|not finished yet)\b/i],
];

/** Classifies a failure from its recorded text (tool result, error message). Anything not recognised as infrastructure is the task's own failure. */
export function classifyFailure(text: unknown): FailureKind {
  const value = typeof text === 'string' ? text : (() => { try { return JSON.stringify(text) ?? ''; } catch { return ''; } })();
  for (const [kind, pattern] of INFRA) if (pattern.test(value)) return kind;
  return 'reasoning';
}

/** Typed errors from the provider adapter and the HTTP layer count as infrastructure whatever their message says. */
export function classifyError(error: unknown): FailureKind {
  const e = error as { status?: number; statusCode?: number; code?: unknown; message?: unknown } | null | undefined;
  const status = Number(e?.status ?? e?.statusCode);
  if (status === 401) return 'credential';
  if (status === 403) return 'permission';
  if (status === 408 || status === 429 || status >= 500) return status === 408 ? 'network' : 'provider';
  return classifyFailure(`${String(e?.code ?? '')} ${String(e?.message ?? error ?? '')}`);
}

// ── Task state ────────────────────────────────────────────────────────────────────────────────────────────────────────

export type TaskStatus = 'active' | 'completed' | 'failed' | 'blocked' | 'cancelled';

export interface TaskReasoningState {
  runId: string;
  conversationId?: string;
  /** The effort the next request of this task uses. */
  currentEffort: ReasoningEffort;
  /** The level the task started at (explicit or detected). The ladder never goes below it. */
  startEffort: ReasoningEffort;
  nonFailureCount: number;
  highFailureCount: number;
  maxFailureCount: number;
  escalationReason: EscalationReason;
  lastFailureId?: string;
  /** Failure ids already counted, so a replay after reconnect or resume cannot count the same attempt twice. */
  countedFailureIds: string[];
  status: TaskStatus;
}

export interface ReasoningTransition {
  runId: string;
  from: ReasoningEffort;
  to: ReasoningEffort;
  trigger: EscalationReason;
  failureIds: string[];
  at: string;
}

/** A new independent task. It never inherits another task's counters or level. */
export function createReasoningState(input: { runId: string; conversationId?: string; prompt?: string | null; start?: StartDecision }): TaskReasoningState {
  const start = input.start ?? resolveStartEffort(input.prompt);
  return {
    runId: input.runId, ...(input.conversationId ? { conversationId: input.conversationId } : {}),
    currentEffort: start.effort, startEffort: start.effort,
    nonFailureCount: 0, highFailureCount: 0, maxFailureCount: 0,
    escalationReason: start.reason, countedFailureIds: [], status: 'active',
  };
}

export interface AttemptOutcome {
  /** Stable id of the attempt (check run id, turn id, request attempt id). The same id is never counted twice. */
  id: string;
  /** Not given means the attempt failed on its own merits; pass the kind of any infrastructure problem. */
  kind?: FailureKind;
  at?: string;
}

/** Records one failed attempt. Pure: returns the new state and, when the level changed, the audit transition. */
export function recordFailedAttempt(state: TaskReasoningState, outcome: AttemptOutcome): { state: TaskReasoningState; transition?: ReasoningTransition } {
  if (state.status !== 'active') return { state };
  if ((outcome.kind ?? 'reasoning') !== 'reasoning') return { state };
  if (state.countedFailureIds.includes(outcome.id)) return { state };
  const next: TaskReasoningState = { ...state, countedFailureIds: [...state.countedFailureIds, outcome.id], lastFailureId: outcome.id };
  const at = outcome.at ?? new Date().toISOString();
  const move = (to: ReasoningEffort, trigger: EscalationReason): { state: TaskReasoningState; transition: ReasoningTransition } => ({
    state: { ...next, currentEffort: to, escalationReason: trigger },
    transition: { runId: state.runId, from: state.currentEffort, to, trigger, failureIds: next.countedFailureIds.slice(-FAILURES_PER_LEVEL), at },
  });
  if (state.currentEffort === 'none') {
    next.nonFailureCount += 1;
    return next.nonFailureCount >= FAILURES_PER_LEVEL ? move('high', 'non_failure_threshold') : { state: next };
  }
  if (state.currentEffort === 'high') {
    next.highFailureCount += 1;
    return next.highFailureCount >= FAILURES_PER_LEVEL ? move('max', 'high_failure_threshold') : { state: next };
  }
  next.maxFailureCount += 1;
  return { state: next };
}

/** A user escalation that is already clear from the request and the artifact (see classifyRefinement) moves a none task up one level at once. */
export function recordRefinement(state: TaskReasoningState, verdict: RefinementVerdict, at = new Date().toISOString()): { state: TaskReasoningState; transition?: ReasoningTransition } {
  if (state.status !== 'active') return { state };
  if (verdict === 'substantial_upgrade' && state.currentEffort === 'none') {
    return { state: { ...state, currentEffort: 'high', escalationReason: 'repeated_refinement' },
      transition: { runId: state.runId, from: 'none', to: 'high', trigger: 'repeated_refinement', failureIds: [], at } };
  }
  return { state };
}

/** Verified completion. The state is closed; the next independent task is built with createReasoningState and starts from its own prompt. */
export function completeTask(state: TaskReasoningState, status: Exclude<TaskStatus, 'active'> = 'completed'): TaskReasoningState {
  return { ...state, status };
}

/** The level the next independent task starts at after this one ended: always the ordinary start, never this task's level. */
export const NEXT_TASK_DEFAULT: ReasoningEffort = 'none';

// ── Stateless use (callers that already keep the history themselves) ──────────────────────────────────────────────────

/**
 * The effort after a list of failed attempts, replayed from the start level. Used where the history is already durable
 * (the Computer Agent's turn list, the builder's repair rounds): the same history always gives the same effort, so a
 * reconnect, a resume or a sub-agent that is handed the request and the history lands on the same level.
 */
export function effortAfterFailures(start: StartDecision | ReasoningEffort, failures: ReadonlyArray<AttemptOutcome | string>): ReasoningEffort {
  const decision: StartDecision = typeof start === 'string' ? { effort: start, reason: start === 'none' ? 'default' : 'explicit_effort' } : start;
  let state = createReasoningState({ runId: 'replay', start: decision });
  failures.forEach((failure, index) => {
    state = recordFailedAttempt(state, typeof failure === 'string' ? { id: `f${index}` } : failure).state;
  });
  return state.currentEffort;
}

/** The effort for a request given its text and how many genuine failed attempts it already had. */
export function effortForRequest(prompt: string | undefined | null, failedAttempts = 0): ReasoningEffort {
  return effortAfterFailures(resolveStartEffort(prompt), Array.from({ length: Math.max(0, Math.floor(failedAttempts)) }, (_, i) => ({ id: `a${i}` })));
}

/** A client may also carry the level it was on; the server never goes below what the request's own wording and failures justify. */
export function settleEffort(prompt: string | undefined | null, failedAttempts: number, carried?: ReasoningEffort): ReasoningEffort {
  return higherEffort(effortForRequest(prompt, failedAttempts), carried ?? 'none');
}

// ── User refinement: a signal checked against the artifact, never a keyword alone ────────────────────────────────────

export type RefinementVerdict = 'ordinary' | 'failed_attempt' | 'substantial_upgrade';

const DISSATISFIED = /\b(?:still\s+(?:does(?:\s?n[o']t|\s+not)|doesn't|not|broken|happening|fails?|wrong|the same)|not\s+(?:good|working|right|enough|what\s+i\s+(?:asked|wanted))|didn'?t\s+(?:fix|work|implement|change)|did\s+not\s+(?:fix|work|implement|change)|again\s+(?:broken|wrong)|too\s+basic|below\s+(?:the\s+)?(?:standard|expectation)|not\s+acceptable|you\s+(?:did\s*n[o']t|did\s+not|missed|ignored))\b/i;
const UPGRADE = /\b(?:more\s+(?:advanced|sophisticated|complex|premium|polished)|increase\s+the\s+(?:animation|motion|quality)|much\s+(?:better|more\s+advanced)|take\s+it\s+(?:further|to\s+the\s+next\s+level))\b/i;

export interface RefinementEvidence {
  /** A recorded check, test or inspection of the current artifact shows it misses the stated acceptance criteria. */
  artifactMissesCriteria?: boolean;
  /** The new requirement is clearly a large step up in scope compared with the current artifact. */
  scopeClearlyLarger?: boolean;
}

/**
 * Feedback alone never counts. "Still broken" counts as a failed attempt only when a recorded check agrees; "more
 * advanced" upgrades the level only when the new scope really is larger. A colour or title change is ordinary.
 */
export function classifyRefinement(feedback: string | undefined | null, evidence: RefinementEvidence): RefinementVerdict {
  const text = String(feedback ?? '');
  if (DISSATISFIED.test(text) && evidence.artifactMissesCriteria) return 'failed_attempt';
  if ((UPGRADE.test(text) || advancedHits(text) >= 2) && evidence.scopeClearlyLarger) return 'substantial_upgrade';
  return 'ordinary';
}

// ── Small truthful indicator text ─────────────────────────────────────────────────────────────────────────────────────

/** The label for the run detail, or undefined for the ordinary level (nothing to explain). */
export function describeEffort(state: Pick<TaskReasoningState, 'currentEffort' | 'escalationReason'>): string | undefined {
  const { currentEffort: effort, escalationReason: why } = state;
  if (effort === 'none') return undefined;
  const name = effort === 'max' ? 'Max' : 'High';
  switch (why) {
    case 'explicit_effort': return `${name} — as you asked`;
    case 'explicit_capability': return `${name} — full capability requested`;
    case 'explicit_complexity': return `${name} — advanced task detected`;
    case 'repeated_refinement': return `${name} — escalated after repeated refinement`;
    case 'high_failure_threshold': return 'Max — escalated after 2 High failures';
    case 'non_failure_threshold': return 'High — escalated after 2 failed attempts';
    default: return name;
  }
}

/** The audit event for a level change: ids and the exact request controls only, never reasoning text. */
export function transitionAudit(transition: ReasoningTransition, request: { route: string; model: string; protocol: string; controls: Record<string, unknown> }): Record<string, unknown> {
  return { event: 'reasoning_effort_transition', ...transition, route: request.route, model: request.model, protocol: request.protocol, controls: request.controls, thinkingEnabled: transition.to !== 'none' };
}
