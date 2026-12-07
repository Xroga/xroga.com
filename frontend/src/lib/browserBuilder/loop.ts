/**
 * The build, check and repair loop of the browser builder (RFC-001). It holds no authority: the model steps, the
 * running of the site and the saving are given to it, so each can be the reader's browser or the server as the design
 * requires.
 */
export type Effort = 'none' | 'high';
export type StepStatus = 'pending' | 'active' | 'done' | 'failed';
export interface PlanStep { id: string; title: string; status: StepStatus }
export type BuildFiles = Record<string, string>;
/** What a step wrote; `unapplied` names the changes that could not be put into the files. */
export type Written = BuildFiles | { files: BuildFiles; unapplied: string[] };

export interface CheckResult {
  /** Problems that stop the build from being called done, each a plain sentence. */
  failures: string[];
  /** What was really tried, for the reader. */
  checked: string[];
  /** What could not be tried here. */
  unchecked: string[];
}

export type BuildStatus = 'planning' | 'writing' | 'checking' | 'repairing' | 'done' | 'needs_reader' | 'cancelled';

export interface BuildSession {
  id: string;
  request: string;
  status: BuildStatus;
  plan: PlanStep[];
  files: BuildFiles;
  /** The files of the build this one changes, when the reader asked for a change. */
  base?: BuildFiles;
  /** The repository the build changes, when the chat has one selected. */
  repo?: { name: string; branch: string; outline?: string };
  check?: CheckResult;
  repairs: number;
  /** Why the reader is needed, in plain words. */
  question?: string;
  /** Fingerprints of failures already met, with the files they were met on. */
  seen: string[];
  /** Changes the last step meant to make that are not in the files yet. */
  unapplied?: string[];
}

export interface BuilderDeps {
  plan(request: string, effort: Effort, signal?: AbortSignal): Promise<string[]>;
  write(request: string, plan: readonly string[], effort: Effort, signal?: AbortSignal, base?: BuildFiles): Promise<Written>;
  /** Returns only the files it changes. */
  repair(request: string, files: BuildFiles, failures: readonly string[], effort: Effort, signal?: AbortSignal): Promise<Written>;
  check(files: BuildFiles, signal?: AbortSignal): Promise<CheckResult>;
  save(session: BuildSession): Promise<void>;
  onChange?(session: BuildSession): void;
}

export const newBuildSession = (id: string, request: string, base?: BuildFiles): BuildSession =>
  ({ id, request, status: 'planning', plan: [], files: {}, repairs: 0, seen: [], ...(base ? { base } : {}) });

/** A small, stable fingerprint; it only has to tell two states of one session apart. */
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36) + ':' + text.length;
}

const sorted = (files: BuildFiles) => Object.keys(files).sort().map((path) => [path, files[path]]);

const CHECK_STEP = 'check';

const read = (written: Written): { files: BuildFiles; unapplied: string[] } =>
  Array.isArray((written as { unapplied?: unknown }).unapplied) ? written as { files: BuildFiles; unapplied: string[] } : { files: written as BuildFiles, unapplied: [] };

const AGAIN = 'This problem was still there after the last repair. Find its real cause and fix it a different way.';

function mark(plan: PlanStep[], status: StepStatus, only?: (step: PlanStep) => boolean): PlanStep[] {
  return plan.map((step) => (!only || only(step) ? { ...step, status } : step));
}

/**
 * Runs a session until it is done or needs the reader. Giving it a saved session continues from the step that was
 * saved: finished steps are not paid for again.
 */
export async function runBuild(start: BuildSession, deps: BuilderDeps, signal?: AbortSignal): Promise<BuildSession> {
  let session: BuildSession = { ...start, question: undefined };
  if (session.status === 'done') return session;
  if (session.status === 'needs_reader' || session.status === 'cancelled') {
    // The reader chose to go on: failures met before are allowed one more attempt.
    session = { ...session, status: Object.keys(session.files).length ? 'checking' : session.plan.length ? 'writing' : 'planning', seen: [] };
  }
  const keep = async (change: Partial<BuildSession>) => {
    session = { ...session, ...change };
    await deps.save(session);
    deps.onChange?.(session);
  };
  const stopped = () => Boolean(signal?.aborted);

  try {
    while (true) {
      if (stopped()) { await keep({ status: 'cancelled' }); return session; }
      if (session.status === 'planning') {
        const titles = (await deps.plan(session.request, 'none', signal)).map((title) => title.trim()).filter(Boolean);
        if (!titles.length) { await keep({ status: 'needs_reader', question: 'No plan could be made from this request. Describe what should be built.' }); return session; }
        const plan: PlanStep[] = titles.map((title, index) => ({ id: 'step-' + index, title, status: index ? 'pending' : 'active' }));
        await keep({ status: 'writing', plan: [...plan, { id: CHECK_STEP, title: 'Run it and check the result', status: 'pending' }] });
      } else if (session.status === 'writing') {
        const { files: written, unapplied } = read(await deps.write(session.request, session.plan.filter((step) => step.id !== CHECK_STEP).map((step) => step.title), 'none', signal, session.base));
        // A change returns only what it touched; everything else stays as it was.
        const files = Object.keys(written).length || unapplied.length ? { ...session.base, ...written } : written;
        if (!Object.keys(files).length) { await keep({ status: 'needs_reader', question: 'No files were written. Try again, or describe the request differently.' }); return session; }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        await keep({ status: 'checking', files, plan, unapplied });
      } else if (session.status === 'checking') {
        const ran = await deps.check(session.files, signal);
        if (stopped()) continue;
        // A change that is not in the files is a failure even when what is there runs.
        const check = session.unapplied?.length ? { ...ran, failures: [...session.unapplied, ...ran.failures] } : ran;
        if (!check.failures.length) { await keep({ status: 'done', check, plan: mark(session.plan, 'done') }); return session; }
        const met = fingerprint([...check.failures].sort()) + '|' + fingerprint(sorted(session.files));
        if (session.seen.includes(met)) {
          await keep({ status: 'needs_reader', check, plan: mark(session.plan, 'failed', (step) => step.id === CHECK_STEP),
            question: 'The same problem is still there and the last repair changed nothing: ' + check.failures[0] });
          return session;
        }
        await keep({ status: 'repairing', check, seen: [...session.seen, met] });
      } else {
        const failures = session.check?.failures ?? [];
        // The same problem met on different files: the earlier fix did not work.
        const before = session.seen.slice(0, -1).some((met) => met.startsWith(fingerprint([...failures].sort()) + '|'));
        const { files: changed, unapplied } = read(await deps.repair(session.request, session.files, before ? [AGAIN, ...failures] : failures, 'high', signal));
        // The same check runs again on whatever came back; unchanged files are caught there.
        await keep({ status: 'checking', files: { ...session.files, ...changed }, repairs: session.repairs + 1, unapplied });
      }
    }
  } catch (error) {
    if (stopped()) { await keep({ status: 'cancelled' }); return session; }
    // A refused or failed step keeps everything made so far; the reader decides whether to go on.
    const reason = error instanceof Error ? error.message : 'A step failed.';
    const resumeAt = session.status;
    await keep({ status: 'needs_reader', question: reason });
    return { ...session, status: 'needs_reader', question: reason + (resumeAt === 'planning' ? '' : ' The work so far is saved.') };
  }
}
