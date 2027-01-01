/**
 * One first call decides who does a message, and does it itself when words are the whole job. Its first characters are either
 * the answer, shown as it is written, or a marker naming the worker that has to do it, which then starts at once. The planner
 * is asked only when a repository is open, a build is resumed, or the first call gave no decision.
 */
import { LEFT } from './chatRunControl';
import type { Phase1ChatResult, SemanticRequestPlan } from './api';

type Goal = SemanticRequestPlan['goalContract'];
export type AnswerHandlers = {
  signal?: AbortSignal;
  /** `written`: the whole answer is there; only photos and links may still be added. */
  onPartial?: (text: string, written?: boolean) => void;
  onProgress?: (frame: Record<string, unknown>) => void;
};
export type RunAnswer = (body: Record<string, unknown>, options: AnswerHandlers) => Promise<Phase1ChatResult>;

/** The mark the web search button writes into the message: the person chose a search, so words from memory are not the answer. */
const PRESSED_WEB_SEARCH = /@web\s*search\b/gi;
export const pressedWebSearch = (prompt: string): boolean => prompt.search(PRESSED_WEB_SEARCH) >= 0;

/**
 * Whether the plan says this is a scheduled task, asked once the lead has already answered in words. The plan can depend on
 * the parallel answer's first words, which take minutes when it thinks hardest, and a finished answer is not held for that:
 * on 2026-12-30 an answer ready in 58 seconds was shown after five minutes.
 */
export async function saysScheduled(plan: Promise<{ goalContract: { scheduledTask?: boolean } }> | undefined, waitMs = 8_000): Promise<boolean> {
  if (!plan) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), waitMs); });
  try {
    return await Promise.race([plan.then((said) => said.goalContract.scheduledTask === true, () => false), late]);
  } finally {
    clearTimeout(timer);
  }
}

export function canWriteWhilePlanning(turn: {
  prompt: string;
  /** A resumed run. */
  isBuildWork: boolean;
}): boolean {
  const prompt = turn.prompt.trim();
  return Boolean(prompt) && !asksForBuild(prompt) && !turn.isBuildWork;
}

/** The person typed the build command itself, so nobody has to decide anything. */
export const asksForBuild = (prompt: string): boolean => /^\/build\b/i.test(prompt.trim());

export type OpenProject = { repo: string; branch: string; projectRoot?: string };

/** Tells the first call which project is open. What it then does with it is its own decision. */
export const openProjectNote = (project: OpenProject): string =>
  `Xroga note: the person has their project ${project.repo} (branch ${project.branch}) open in this chat. You have not seen its files.`;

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

/** Stands in for the plan when the model said the job is a build and nothing else. */
export function writtenBuildPlan(prompt: string, target?: { target: 'new' | 'earlier'; ref?: number }): SemanticRequestPlan {
  return {
    goalContract: { ...provisionalGoal(prompt), semanticIntent: 'MODIFY', desiredOutcome: 'The thing asked for, built and working.', requiredCapabilities: ['software.implement'], previewRequirement: 'REQUIRED', ...(target ? { buildTarget: target.target, ...(target.target === 'earlier' && target.ref ? { buildRef: target.ref } : {}) } : {}) },
    dispatch: 'build', capabilityIds: ['software.implement'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

/** Stands in for the plan when the model said that only public facts are missing, and wrote the searches itself. */
export function writtenSearchPlan(prompt: string, queries: readonly string[] = []): SemanticRequestPlan {
  const [first = fitSearch(prompt.replace(PRESSED_WEB_SEARCH, ' ')), ...others] = queries;
  return {
    goalContract: { ...provisionalGoal(prompt), semanticIntent: 'INVESTIGATE', requiredCapabilities: ['research.public-web', 'conversation.respond'], requiredAuthorities: ['model:execute', 'network:public-read'],
      freshnessRequirement: 'PREFERRED', ...(first ? { publicWebQuery: first } : {}), ...(others.length ? { publicWebQueries: others } : {}) },
    dispatch: 'chat', capabilityIds: ['research.public-web', 'conversation.respond'], rationale: '', blockers: [],
  } as unknown as SemanticRequestPlan;
}

const needing = (prompt: string, requiredCapabilities: string[], more: Record<string, unknown> = {}): SemanticRequestPlan => ({
  goalContract: { ...provisionalGoal(prompt), semanticIntent: 'EXTERNAL_ACTION', requiredCapabilities, ...more }, dispatch: 'chat', capabilityIds: requiredCapabilities, rationale: '', blockers: [],
} as unknown as SemanticRequestPlan);

/** The plan for the worker the first call named. What a worker may do is still decided by the server, not by this. */
export function writtenPlanFor(prompt: string, worker: Worker, here: { connected: boolean; project?: OpenProject | null }): SemanticRequestPlan {
  switch (worker.kind) {
    // Without an open project there are no files to read, so it is an ordinary answer.
    case 'repo': return here.project ? needing(prompt, ['repository.read', 'conversation.respond'], { semanticIntent: 'INVESTIGATE', requiredAuthorities: ['model:execute', 'repository:read'],
      projectContext: { repo: here.project.repo, branch: here.project.branch, projectRoot: here.project.projectRoot || '/' } }) : writtenAnswerPlan(prompt);
    case 'build': return writtenBuildPlan(prompt, worker.target);
    case 'search': return writtenSearchPlan(prompt, worker.search);
    case 'schedule': return writtenSchedulePlan(prompt);
    // The parts are written at the same time; the searches serve the ordinary answer when that cannot be done.
    case 'report': { const plan = writtenSearchPlan(prompt, worker.search); return { ...plan, goalContract: { ...plan.goalContract, parallelParts: true } } as SemanticRequestPlan; }
    case 'computer': case 'browser': {
      const plan = needing(prompt, ['computer.use']);
      return here.connected ? plan : { ...plan, dispatch: 'blocked', blockers: [worker.kind === 'computer' ? 'COMPUTER_NOT_CONNECTED' : 'BROWSER_NOT_CONNECTED'] } as SemanticRequestPlan;
    }
    case 'app': return worker.act ? needing(prompt, ['business.action']) : needing(prompt, ['business.read'], { semanticIntent: 'INVESTIGATE' });
    // Something built and an app: the lead brings the two together.
    case 'team': return needing(prompt, ['software.implement', 'business.read', 'business.action']);
    case 'apps': {
      const [first, ...others] = worker.search;
      return first ? needing(prompt, ['research.public-web', 'business.action'], { freshnessRequirement: 'PREFERRED', publicWebQuery: first, ...(others.length ? { publicWebQueries: others } : {}) })
        : needing(prompt, ['business.read', 'business.action']);
    }
  }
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
  /** True once words arrive that are the whole answer; false when the model asked for more, or it failed. */
  words: Promise<boolean>;
  /** Who has to do it, when words are not the whole job; false when the first call gave no decision, or failed. */
  worker: Promise<Worker | false>;
  /** Why the first call failed, once it did. */
  failure: () => unknown;
};

export type Worker =
  | { kind: 'search' | 'report'; search: string[] }
  /** `skills`: ways of working the model chose for the build. */
  | { kind: 'build'; skills: string[]; target?: { target: 'new' | 'earlier'; ref?: number } }
  | { kind: 'computer' | 'browser' | 'schedule' | 'repo' }
  | { kind: 'app'; act: boolean }
  | { kind: 'apps'; search: string[] } | { kind: 'team' };

const HAND_ON = '[[more]]';
/** The chat's own word for "this has to be done on their computer or in their browser". Taken for an answer, it cancelled the lead that
 *  was already doing the job and started it a second time (found live 2026-12-24). */
const USE_DEVICE = '[[use-device]]';
/** The mark of an earlier build, copied from the chat instead of an answer: the model meant that this is something to build. */
const BUILD_MARK = '```xroga-build';
/** Without what nobody sees before it: the provider sometimes puts a zero-width space first, which trimStart() keeps, and the marker was shown as the answer. */
const fromFirstLetter = (text: string) => text.replace(/^[\s\u200B\u2060\uFEFF]+/, '');
/** The search service takes 128 characters: a longer line ends at a word. */
const fitSearch = (text: string) => { const line = text.replace(/\s+/g, ' ').replace(/^[\s,:]+/, '').trim(); return [...line].length <= 128 ? line : [...line].slice(0, 128).join('').replace(/\s+\S*$/, ''); };
const searchesIn = (text: string) => [...new Set(text.split('|').map(fitSearch).filter((line) => /[\p{L}\p{N}]/u.test(line)))].slice(0, 8);

/** The worker a marker names. Undefined while the marker is not complete or there is none; false for one that names nobody. */
export function workerIn(reply: string): Worker | false | undefined {
  if (fromFirstLetter(reply).startsWith(USE_DEVICE)) return { kind: 'computer' };
  if (fromFirstLetter(reply).startsWith(BUILD_MARK)) return { kind: 'build', skills: [] };
  const marker = /^\[\[more\b[\s:,]*([^\]]*)\]\]/.exec(fromFirstLetter(reply));
  if (!marker) return undefined;
  const [, name = '', rest = ''] = /^([a-z]*)\b[\s,:]*([\s\S]*)$/i.exec(marker[1]!.trim()) ?? [];
  switch (name.toLowerCase()) {
    case 'search': case 'report': return { kind: name.toLowerCase() as 'search' | 'report', search: searchesIn(rest) };
    case 'computer': case 'browser': case 'schedule': case 'repo': return { kind: name.toLowerCase() as 'computer' | 'browser' | 'schedule' | 'repo' };
    case 'app': return { kind: 'app', act: !/^read\b/i.test(rest) };
    case 'apps': return { kind: 'apps', search: searchesIn(rest) };
    case 'team': return { kind: 'team' };
    case 'build': {
      const parts = rest.split(/[\s,:]+/).filter(Boolean);
      const first = parts[0]?.toLowerCase();
      const which = first === 'new' || first === 'earlier' ? first : undefined;
      const ref = Number(parts[1]);
      const numbered = which === 'earlier' && Number.isInteger(ref) && ref >= 1;
      return { kind: 'build', skills: parts.slice(which ? (Number.isInteger(ref) && parts[1] ? 2 : 1) : 0), ...(which ? { target: { target: which, ...(numbered ? { ref } : {}) } } : {}) };
    }
    // Now and then the name is left out and only the searches are written.
    default: { const search = searchesIn(marker[1]!); return search.length ? { kind: 'search', search } : false; }
  }
}

/** Undefined while the first characters could still turn out to be the marker. */
export function wordsAreTheAnswer(text: string): boolean | undefined {
  const start = fromFirstLetter(text);
  if (start.startsWith(HAND_ON.slice(0, 6)) || start.startsWith(USE_DEVICE) || start.startsWith(BUILD_MARK)) return false;
  return HAND_ON.startsWith(start) || USE_DEVICE.startsWith(start) || BUILD_MARK.startsWith(start) ? undefined : true;
}

/** The turn on screen stops waiting the moment its chat is left or Stop is pressed, whatever the call does. */
export const whileHere = <T>(wait: Promise<T>, chat: AbortSignal): Promise<T> => new Promise<T>((resolve, reject) => {
  const gone = () => reject(chat.reason);
  if (chat.aborted) { gone(); return; }
  chat.addEventListener('abort', gone, { once: true });
  wait.then(resolve, reject).finally(() => chat.removeEventListener('abort', gone));
});

export function startEarlyAnswer(body: Record<string, unknown>, signal: AbortSignal, run: RunAnswer): EarlyAnswer {
  const controller = new AbortController();
  // Leaving the chat only stops listening: who does the job is still needed, to carry it on.
  const stop = () => { if (signal.reason !== LEFT) controller.abort(); };
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  let live: AnswerHandlers | undefined;
  let latest: string | undefined;
  let written: boolean | undefined;
  const progress: Record<string, unknown>[] = [];
  let decide: (value: boolean) => void = () => undefined;
  const words = new Promise<boolean>((resolve) => { decide = resolve; });
  let name: (value: Worker | false) => void = () => undefined;
  const worker = new Promise<Worker | false>((resolve) => { name = resolve; });
  const read = (text: string) => {
    const said = wordsAreTheAnswer(text);
    if (said !== undefined) decide(said);
    if (said) name(false);
    else { const named = workerIn(text); if (named !== undefined) name(named); }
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
  let failed: unknown;
  let reply: string | undefined;
  const settled = answer.then((result) => { reply = result?.response; read(result?.response ?? ''); decide(wordsAreTheAnswer(result?.response ?? '') === true); name(false); }, (error: unknown) => { failed = error; decide(false); name(false); })
    .finally(() => signal.removeEventListener('abort', stop));
  return {
    adopt: (handlers) => {
      live = handlers;
      for (const frame of progress.splice(0)) handlers.onProgress?.(frame);
      if (latest !== undefined) handlers.onPartial?.(latest, written);
      return answer;
    },
    discard: stop,
    begins: (mark) => (reply ?? latest ?? '').trimStart().startsWith(mark),
    settled,
    words,
    worker,
    failure: () => failed,
  };
}

/** The first call broke off or named nobody, so the same question is worth one more try. A refusal, such as a used-up allowance, is not. */
export const worthDecidingAgain = (failure: unknown): boolean =>
  failure === undefined || planningUnavailable(failure) || failure instanceof TypeError;

/** What the reader is told when the plan is blocked: the reason in plain words, and what to do about it where there is something to do. */
export function blockedReply(blockers: readonly string[]): string {
  if (blockers.includes('COMPUTER_NOT_CONNECTED')) {
    return 'This needs your computer, and none is connected to this chat. Press “Connect computer” under the message box, then send it again and Xroga will do it there.';
  }
  if (blockers.includes('BROWSER_NOT_CONNECTED')) {
    return 'This has to be done on a website in your own browser, and none is connected to this chat. Connect the Xroga browser extension, or press “Connect computer” under the message box, then send it again and Xroga will do it there.';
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
