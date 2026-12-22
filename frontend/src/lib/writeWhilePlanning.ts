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

/** The mark the web search button writes into the message: its search comes first. */
const PRESSED_WEB_SEARCH = /@web\s*search\b/i;

export function canWriteWhilePlanning(turn: {
  prompt: string;
  hasAttachments: boolean;
  hasProject: boolean;
  /** A resumed run. */
  isBuildWork: boolean;
}): boolean {
  const prompt = turn.prompt.trim();
  return Boolean(prompt) && !prompt.startsWith('/') && !turn.hasAttachments && !turn.hasProject
    && !turn.isBuildWork && !PRESSED_WEB_SEARCH.test(prompt);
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
export function writtenAnswerPlan(prompt: string): SemanticRequestPlan {
  return {
    goalContract: provisionalGoal(prompt), dispatch: 'chat', capabilityIds: ['conversation.respond'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** Stands in for the plan when the model said the job is a build and nothing else. */
export function writtenBuildPlan(prompt: string, target?: { target: 'new' | 'earlier'; ref?: number }): SemanticRequestPlan {
  return {
    goalContract: { ...provisionalGoal(prompt), semanticIntent: 'BUILD', desiredOutcome: 'The thing asked for, built and working.', requiredCapabilities: ['software.implement'], previewRequirement: 'REQUIRED', ...(target ? { buildTarget: target.target, ...(target.target === 'earlier' && target.ref ? { buildRef: target.ref } : {}) } : {}) },
    dispatch: 'build', capabilityIds: ['software.implement'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** Stands in for the plan when the model said that only public facts are missing, and wrote the searches itself. */
export function writtenSearchPlan(prompt: string, queries: readonly string[]): SemanticRequestPlan {
  const [first, ...others] = queries;
  return {
    goalContract: { ...provisionalGoal(prompt), semanticIntent: 'INVESTIGATE', requiredCapabilities: ['research.public-web', 'conversation.respond'], requiredAuthorities: ['model:execute', 'network:public-read'],
      freshnessRequirement: 'PREFERRED', publicWebQuery: first, ...(others.length ? { publicWebQueries: others } : {}) },
    dispatch: 'chat', capabilityIds: ['research.public-web', 'conversation.respond'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** Stands in for the plan when the model said the message is about something done later or again and again. */
export function writtenSchedulePlan(prompt: string): SemanticRequestPlan {
  const plan = writtenAnswerPlan(prompt);
  return { ...plan, goalContract: { ...plan.goalContract, scheduledTask: true } } as SemanticRequestPlan;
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
    && (goal.freshnessRequirement ?? 'NONE') === 'NONE' && !goal.publicWebQuery
    && (goal.contextComplexity === 'low' || goal.contextComplexity === 'medium')
    && list(goal.presentation).every(item => WRITTEN.has(String((item as { kind?: unknown }).kind))) && !goal.presentationIssue && !list(goal.deliverables).length
    && list(goal.answerObligations).every(item => list((item as { formats?: unknown }).formats).every(format => WRITTEN.has(String(format))));
}

export type EarlyAnswer = {
  /** Show what has been written so far, keep showing the rest, and return the checked answer. */
  adopt: (handlers: AnswerHandlers) => Promise<Phase1ChatResult>;
  /** Stop listening. Nothing from this request is shown. */
  discard: () => void;
  /** Resolves when the request is over, however it ended. */
  settled: Promise<void>;
  /** True once words arrive that are the whole answer; false when the model asked for more, or it failed. */
  words: Promise<boolean>;
  /** Set when the model said the whole job is building something, so no plan is needed to start: the ways of working it chose. */
  build: Promise<string[] | false>;
  /** The searches the model wrote when only public facts are missing, or 'schedule': these start without a plan too. */
  direct: Promise<{ search: string[] } | 'schedule' | false>;
  /** Which build the model said a build request is about, once its marker has been read. */
  buildTarget: () => { target: 'new' | 'earlier'; ref?: number } | undefined;
};

const HAND_ON = '[[more]]';
const BUILD = /^\[\[more:build\b([^\]]*)\]\]/;
const SEARCH = /^\[\[more:search\b([^\]]*)\]\]/;
const SCHEDULE = /^\[\[more:schedule\b[^\]]*\]\]/;
/** The search service takes 128 characters: a longer line ends at a word. */
const fitSearch = (text: string) => { const line = text.replace(/\s+/g, ' ').replace(/^[\s,:]+/, '').trim(); return [...line].length <= 128 ? line : [...line].slice(0, 128).join('').replace(/\s+\S*$/, ''); };
/** Undefined while the first characters could still turn out to be the marker. */
export function wordsAreTheAnswer(text: string): boolean | undefined {
  const start = text.trimStart();
  if (start.startsWith(HAND_ON.slice(0, 6))) return false;
  return HAND_ON.startsWith(start) ? undefined : true;
}

export function startEarlyAnswer(body: Record<string, unknown>, signal: AbortSignal, run: RunAnswer): EarlyAnswer {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  let chosenTarget: { target: 'new' | 'earlier'; ref?: number } | undefined;
  let live: AnswerHandlers | undefined;
  let latest: string | undefined;
  let written: boolean | undefined;
  const progress: Record<string, unknown>[] = [];
  let decide: (value: boolean) => void = () => undefined;
  const words = new Promise<boolean>((resolve) => { decide = resolve; });
  let decideBuild: (value: string[] | false) => void = () => undefined;
  const build = new Promise<string[] | false>((resolve) => { decideBuild = resolve; });
  let decideDirect: (value: { search: string[] } | 'schedule' | false) => void = () => undefined;
  const direct = new Promise<{ search: string[] } | 'schedule' | false>((resolve) => { decideDirect = resolve; });
  const read = (text: string) => {
    const said = wordsAreTheAnswer(text);
    if (said !== undefined) decide(said);
    if (said) { decideBuild(false); decideDirect(false); }
    const searches = SEARCH.exec(text.trimStart())?.[1]!.split('|').map(fitSearch).filter((line) => /[\p{L}\p{N}]/u.test(line));
    if (searches?.length) { decideBuild(false); decideDirect({ search: [...new Set(searches)].slice(0, 8) }); }
    if (SCHEDULE.test(text.trimStart())) { decideBuild(false); decideDirect('schedule'); }
    const marker = BUILD.exec(text.trimStart());
    if (marker) {
      const parts = marker[1]!.split(/[\s,:]+/).filter(Boolean);
      const first = parts[0]?.toLowerCase();
      if (first === 'new' || first === 'earlier') {
        const ref = Number(parts[1]);
        chosenTarget = { target: first, ...(first === 'earlier' && Number.isInteger(ref) && ref >= 1 ? { ref } : {}) };
      }
      decideBuild(parts.filter((part, at) => !(at === 0 && chosenTarget) && !(at === 1 && chosenTarget?.ref)).slice(0, 3));
    }
  };
  const answer = Promise.resolve().then(() => run({ ...body, mayHandOn: true }, {
    signal: controller.signal,
    onPartial: (text, done) => {
      read(text);
      if (wordsAreTheAnswer(text) !== true) return;
      if (live) live.onPartial?.(text, done);
      else { latest = text; written = done; }
    },
    onProgress: (frame) => {
      if (live) live.onProgress?.(frame);
      else progress.push(frame);
    },
  }));
  const settled = answer.then((result) => { read(result?.response ?? ''); decide(wordsAreTheAnswer(result?.response ?? '') === true); decideBuild(false); decideDirect(false); }, () => { decide(false); decideBuild(false); decideDirect(false); })
    .finally(() => signal.removeEventListener('abort', stop));
  return {
    adopt: (handlers) => {
      live = handlers;
      for (const frame of progress.splice(0)) handlers.onProgress?.(frame);
      if (latest !== undefined) handlers.onPartial?.(latest, written);
      return answer;
    },
    discard: stop,
    settled,
    words,
    build,
    direct,
    buildTarget: () => chosenTarget,
  };
}

/** What the reader is told when the plan is blocked: the reason in plain words, and what to do about it where there is something to do. */
export function blockedReply(blockers: readonly string[]): string {
  if (blockers.includes('COMPUTER_NOT_CONNECTED')) {
    return 'This needs your computer, and none is connected to this chat. Press “Connect computer” under the message box, then send it again and Xroga will do it there.';
  }
  return blockers.length
    ? `I can't complete that with the capabilities or authorization currently available: ${blockers.join(' · ')}`
    : 'I did not understand what should be done here. Tell me what you want to have at the end, and where, and I will start on it.';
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
