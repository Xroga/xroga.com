/**
 * Write while planning: the answer starts at the same time as the plan, and the plan still decides
 * whether anyone sees it.
 *
 * The early request asks only for an ordinary read-only answer, with no repository, file, search or
 * action. It is shown only when the finished plan is exactly that. Otherwise it is dropped and the
 * turn continues as the plan says. A dropped answer has still been paid for.
 */
import type { Phase1ChatResult, SemanticRequestPlan } from './api';

type Goal = SemanticRequestPlan['goalContract'];
export type AnswerHandlers = {
  signal?: AbortSignal;
  /** `written`: the whole answer is there; only photos and links may still be added. */
  onPartial?: (text: string, written?: boolean) => void;
  onProgress?: (frame: Record<string, unknown>) => void;
};
export type RunAnswer = (body: Record<string, unknown>, options: AnswerHandlers) => Promise<Phase1ChatResult>;

/** A request that asks to search, or names a web address, would start a search before it was planned. */
const ASKS_FOR_THE_WEB = /https?:\/\/|www\.|\b(?:search|google|browse|look\s+(?:it\s+|this\s+)?up|on\s+the\s+web|online|sources?|cite|citations?)\b/i;

export function canWriteWhilePlanning(turn: {
  prompt: string;
  hasAttachments: boolean;
  hasProject: boolean;
  /** A build, a build update, a build clarification or a resumed run. */
  isBuildWork: boolean;
}): boolean {
  const prompt = turn.prompt.trim();
  return Boolean(prompt) && !prompt.startsWith('/') && !turn.hasAttachments && !turn.hasProject
    && !turn.isBuildWork && !ASKS_FOR_THE_WEB.test(prompt);
}

/** The plain read-only answer that most turns are planned as. It grants nothing beyond writing text. */
export function provisionalGoal(prompt: string) {
  const goal = prompt.trim();
  return {
    version: '1.0' as const,
    goal,
    desiredOutcome: 'A direct written answer.',
    semanticIntent: 'ANSWER' as const,
    constraints: [] as string[],
    acceptance: [] as string[],
    historyContext: [] as string[],
    projectContext: null,
    deliverables: [] as never[],
    requiredCapabilities: ['conversation.respond'],
    requiredAuthorities: ['model:execute'],
    freshnessRequirement: 'NONE' as const,
    sourcePolicy: { mode: 'any' as const, scope: 'public_web' as const, officialDomains: [] as string[] },
    previewRequirement: 'NONE' as const,
    publicationRequirement: 'NONE' as const,
    deploymentRequirement: 'NONE' as const,
    risks: [] as string[],
    confidence: 0.9,
    blockers: [] as string[],
    contextComplexity: 'medium' as const,
  };
}

/** The planner being slow or unavailable is not a reason to refuse an ordinary question. */
export function planningUnavailable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 500;
}

/** Stands in for a plan that never arrived: a written, read-only answer and nothing else. */
export function writtenAnswerPlan(prompt: string, media?: 'make'): SemanticRequestPlan {
  return {
    goalContract: { ...provisionalGoal(prompt), ...(media ? { media } : {}) }, dispatch: 'chat', capabilityIds: ['conversation.respond'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** A change to a build already in this chat is something to build; the plan that says so is known without a model call. */
export function buildPlan(prompt: string): SemanticRequestPlan {
  return {
    goalContract: {
      ...provisionalGoal(prompt), desiredOutcome: 'The existing build changed as asked.', semanticIntent: 'BUILD',
      requiredCapabilities: ['software.implement'], requiredAuthorities: ['model:execute'], previewRequirement: 'REQUIRED',
    }, dispatch: 'build', capabilityIds: ['software.implement'], rationale: 'A change to the build already in this chat.', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** Shapes an answer writes directly. Calculators and relationship diagrams are written again with the plan's outline. */
const WRITTEN: ReadonlySet<string> = new Set(['prose', 'table', 'steps']);

/** True only when the finished plan is the same ordinary answer that was already being written. */
export function plannedAsPlainAnswer(plan: Pick<SemanticRequestPlan, 'dispatch' | 'goalContract' | 'directResponse' | 'blockers'>): boolean {
  const goal = plan.goalContract as Goal & Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  return plan.dispatch === 'chat' && !plan.directResponse?.trim() && !list(plan.blockers).length
    && goal.semanticIntent === 'ANSWER'
    && list(goal.requiredCapabilities).length === 1 && list(goal.requiredCapabilities)[0] === 'conversation.respond'
    && (goal.freshnessRequirement ?? 'NONE') === 'NONE' && !goal.publicWebQuery && !goal.media
    && (goal.contextComplexity === 'low' || goal.contextComplexity === 'medium')
    && list(goal.presentation).every(item => WRITTEN.has(String((item as { kind?: unknown }).kind))) && !goal.presentationIssue && !list(goal.deliverables).length
    && list(goal.answerObligations).every(item => list((item as { formats?: unknown }).formats).every(format => WRITTEN.has(String(format))));
}

export type EarlyAnswer = {
  /** Show what has been written so far, keep showing the rest, and return the checked answer. */
  adopt: (handlers: AnswerHandlers) => Promise<Phase1ChatResult>;
  /** Stop listening. Nothing from this request is shown. */
  discard: () => void;
  /** True once the reply has begun with this mark, by which the assistant asks for something before it can answer. */
  begins: (mark: string) => boolean;
  /** Resolves when the request is over, however it ended. */
  settled: Promise<void>;
};

/**
 * Showing the draft before the plan arrives. `show` paints each piece as it is written, so the planner is never
 * on the path to the first visible words of an ordinary answer. `retract` runs once if the draft was shown and the
 * plan then turns out to be a build or an action: the draft is taken away and that work takes over the message.
 */
export type EarlyPreview = { show: (text: string, written?: boolean) => void; retract: () => void };

export function startEarlyAnswer(body: Record<string, unknown>, signal: AbortSignal, run: RunAnswer, preview?: EarlyPreview): EarlyAnswer {
  const controller = new AbortController();
  let shown = false;
  let adopted = false;
  const stop = () => {
    controller.abort();
    if (shown && !adopted) { shown = false; try { preview?.retract(); } catch { /* Display only. */ } }
  };
  if (signal.aborted) controller.abort();
  else signal.addEventListener('abort', () => controller.abort(), { once: true });
  let live: AnswerHandlers | undefined;
  let latest: string | undefined;
  let written: boolean | undefined;
  const progress: Record<string, unknown>[] = [];
  const answer = Promise.resolve().then(() => run(body, {
    signal: controller.signal,
    onPartial: (text, done) => {
      if (live) { live.onPartial?.(text, done); return; }
      latest = text; written = done;
      if (preview && !controller.signal.aborted) {
        try { preview.show(text, done); shown = true; } catch { /* Display only. */ }
      }
    },
    onProgress: (frame) => {
      if (live) live.onProgress?.(frame);
      else progress.push(frame);
    },
  }));
  let reply: string | undefined;
  const settled = answer.then((done) => { reply = done.response; }, () => undefined);
  return {
    adopt: (handlers) => {
      adopted = true;
      live = handlers;
      for (const frame of progress.splice(0)) handlers.onProgress?.(frame);
      if (latest !== undefined) handlers.onPartial?.(latest, written);
      return answer;
    },
    discard: stop,
    begins: (mark) => (reply ?? latest ?? '').trimStart().startsWith(mark),
    settled,
  };
}

/** What the reader gets when Xroga cannot do the thing yet: the written help, and plainly what is still needed. */
export function draftInsteadOfRefusal(draft: string, blockers: readonly string[]): string {
  const needs = blockers.map(item => item.trim().replace(/[.\s]+$/, '')).filter(Boolean).join('; ');
  return `${draft.trim()}\n\n**Note:** Nothing was sent or changed. ${needs ? `To do this for you, Xroga still needs: ${needs}.` : 'Xroga cannot carry out this action yet.'}`;
}

/**
 * A reply that failed or stopped part way is asked for once more, but only when asking twice cannot do
 * anything twice: the turn only writes an answer or reads public pages.
 */
export function worthAskingAgain(plan: Pick<SemanticRequestPlan, 'goalContract'>, error: unknown): boolean {
  const capabilities = plan.goalContract?.requiredCapabilities ?? [];
  const readOnly = capabilities.length > 0
    && capabilities.every(id => id === 'conversation.respond' || id === 'attachment.analyze' || id.startsWith('research.'));
  return readOnly && (planningUnavailable(error) || error instanceof TypeError);
}
