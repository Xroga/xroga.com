/**
 * The build, check and repair loop of the browser builder (RFC-001). It holds no authority: the model steps, the
 * running of the site and the saving are given to it, so each can be the reader's browser or the server as the design
 * requires.
 */
import { withHelpers } from './helpers';
export type Effort = 'none' | 'high';
export type StepStatus = 'pending' | 'active' | 'done' | 'failed';
export interface PlanStep { id: string; title: string; status: StepStatus }
export type BuildFiles = Record<string, string>;
/** What a step wrote; `unapplied` names the changes that could not be put into the files. */
export type Written = BuildFiles | { files: BuildFiles; unapplied?: string[]; partial?: boolean; report?: string } | { need: Need } | { question: string } | Turn;
/** The request is about another project of this chat, or a new one; "use" asks to see that project's files as well. */
export interface Turn { project: number | 'new'; use?: boolean }
/** What the model asked to see before writing. */
export interface Need { read: string[]; search: string[]; web: string[]; app?: string[]; docs?: string[]; open?: string[]; database?: string[] }
/** What a writing or repairing step is given beyond the request and the files. */
export interface More { skills?: string[]; history?: string[]; notes?: string; written?: string[]; outline?: string; part?: Share; projects?: string[] }
/** One share of a large build, written at the same time as the others. */
export interface Share { files: string[]; others: string[]; agreement: string; first: boolean }
/** Files the person attached and the chat before the request. Kept in memory only. */
export interface Given { attachments?: Array<{ url: string; name?: string; mimeType?: string }>; material?: string }
export type Planned = string[] | { plan: string[]; skills?: string[]; question?: string; parts?: string[][]; agreement?: string };

export interface CheckResult {
  /** Problems that stop the build from being called done, each a plain sentence. */
  failures: string[];
  /** What was really tried, for the reader. */
  checked: string[];
  /** What could not be tried here. */
  unchecked: string[];
  /** How the page looked on a phone screen, as a JPEG data address. Used for the review and never saved. */
  picture?: string;
}

export type BuildStatus = 'planning' | 'writing' | 'checking' | 'repairing' | 'done' | 'needs_reader' | 'cancelled';

export interface BuildSession {
  /** Files the model has started writing in the step now running. */
  writing?: string[];
  id: string;
  request: string;
  status: BuildStatus;
  plan: PlanStep[];
  files: BuildFiles;
  /** The files of the build this one changes, when the reader asked for a change. */
  base?: BuildFiles;
  /** The repository the build changes, when the chat has one selected. */
  repo?: { name: string; branch: string; outline?: string };
  /** The ZIP this project came in, and what it holds that the model was not shown. */
  upload?: { id: string; name: string; outline?: string };
  check?: CheckResult;
  repairs: number;
  /** Why the reader is needed, in plain words. */
  question?: string;
  /** Fingerprints of failures already met, with the files they were met on. */
  seen: string[];
  /** Changes the last step meant to make that are not in the files yet. */
  unapplied?: string[];
  /** The requests that led to this one that are sent with it, oldest first. */
  history?: string[];
  /** Every earlier request, when more were made than are sent, so a later one can still recall any of them. */
  all?: string[];
  /** The builder skills that fit this request. */
  skills?: string[];
  /** What was looked up for the step being done. */
  notes?: string;
  /** Files completed by replies that were cut off. */
  written?: string[];
  /** The shares of a large new build that are still to be written, and what they agreed on. */
  parts?: string[][];
  agreement?: string;
  /** What the model wrote to the person about what it made. */
  report?: string;
  /** Set while the files shown are the ones from before this change. */
  undone?: boolean;
  /** The files before each change the person made, and those stepped back from. Kept on their device. */
  past?: BuildFiles[];
  future?: BuildFiles[];
  /** Errors the finished preview raised that were already sent back for repair. */
  healed?: string[];
  /** Files the person locked (as bolt.diy locks them): no reply may change them. */
  locked?: string[];
  /** The first build of the product this belongs to. One chat may hold several, and a change stays with its own. */
  project?: string;
  /** Set once nothing more can be answered about which project is meant, so it is not asked again. */
  routed?: boolean;
}

export interface BuilderDeps {
  plan(request: string, effort: Effort, signal?: AbortSignal, history?: string[]): Promise<Planned>;
  write(request: string, plan: readonly string[], effort: Effort, signal?: AbortSignal, base?: BuildFiles, more?: More): Promise<Written>;
  /** Returns only the files it changes. */
  repair(request: string, files: BuildFiles, failures: readonly string[], effort: Effort, signal?: AbortSignal, more?: More): Promise<Written>;
  /** The chat's other projects, when the request may be about one of them; undefined when that is already settled. */
  projects?(): string[] | undefined;
  /** What the session becomes when the request is about another project, a new one, or needs another one's files.
   *  Undefined when that was already done or there is no such project, which ends the asking. */
  turnTo?(turn: Turn): Partial<BuildSession> | undefined;
  look?(need: Need, repo: BuildSession['repo'], signal?: AbortSignal, upload?: string): Promise<{ files: BuildFiles; notes: string }>;
  check(files: BuildFiles, signal?: AbortSignal): Promise<CheckResult>;
  save(session: BuildSession): Promise<void>;
  onChange?(session: BuildSession): void;
  /** The loop sets `file` to hear each file's name as the model starts writing it. */
  watch?: { file?: (path: string) => void };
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

const read = (written: Written): { files: BuildFiles; unapplied: string[]; partial: boolean; need?: Need; question?: string; report?: string; turn?: Turn } => {
  const reply = written as { files?: unknown; unapplied?: string[]; partial?: boolean; need?: Need; question?: unknown; report?: string; project?: unknown; use?: unknown };
  if (typeof reply.question === 'string' && !reply.files) return { files: {}, unapplied: [], partial: false, question: reply.question };
  if ((reply.project === 'new' || typeof reply.project === 'number') && !reply.files) return { files: {}, unapplied: [], partial: false, turn: { project: reply.project, use: reply.use === true } };
  if (reply.need && typeof reply.need === 'object') return { files: {}, unapplied: [], partial: false, need: reply.need };
  return reply.files && typeof reply.files === 'object'
    ? { files: reply.files as BuildFiles, unapplied: reply.unapplied ?? [], partial: Boolean(reply.partial), report: reply.report }
    : { files: written as BuildFiles, unapplied: [], partial: false };
};

const more = (session: BuildSession): More => Object.fromEntries(Object.entries({
  skills: session.skills, history: session.history, notes: session.notes, written: session.written, outline: session.repo?.outline ?? session.upload?.outline,
}).filter(([, value]) => value && value.length));

/** Files that were looked up are no longer listed as unread. */
const without = (outline: string | undefined, files: BuildFiles) =>
  outline?.split(/\n(?=- )/).filter((entry) => !(entry.slice(2).split('\n')[0]! in files)).join('\n');

const AGAIN = 'This problem was still there after the last repair. Find its real cause and fix it a different way. If the code is right for the real platform, the preview may be unable to run that call: write it another way that behaves the same.';

function mark(plan: PlanStep[], status: StepStatus, only?: (step: PlanStep) => boolean): PlanStep[] {
  return plan.map((step) => (!only || only(step) ? { ...step, status } : step));
}

/**
 * Writes the shares at the same time. Each keeps only its own files. Whatever a share did not deliver is left to the
 * ordinary writing step, which continues from the files that are there.
 */
async function writeShares(session: BuildSession, deps: BuilderDeps, signal: AbortSignal | undefined, arrived: (files: BuildFiles) => Promise<unknown>): Promise<{ files: BuildFiles; report?: string; whole: boolean; need?: Need }> {
  const parts = session.parts!;
  const titles = session.plan.filter((step) => step.id !== CHECK_STEP).map((step) => step.title);
  const files: BuildFiles = {};
  let report: string | undefined;
  let fault: unknown;
  let need: Need | undefined;
  const missing = () => parts.map((share) => share.filter((path) => files[path] === undefined));
  // A share that fell short is asked once more, for just what it still lacks, again at the same time as the others.
  for (let round = 0; round < 2; round++) {
    const wanted = missing();
    const asked = wanted.flatMap((share, index) => (share.length ? [index] : []));
    if (!asked.length || signal?.aborted) break;
    const settled = await Promise.allSettled(asked.map((index) => deps.write(session.request, titles, 'none', signal, undefined, {
      ...more(session),
      part: { files: wanted[index]!, others: parts.flat().filter((path) => !wanted[index]!.includes(path)), agreement: session.agreement ?? '', first: index === 0 },
    }).then(async (value) => {
      // A share is shown as soon as it is written, without waiting for the others.
      const own = read(value).files;
      const here = Object.fromEntries(wanted[index]!.flatMap((path) => (own[path] === undefined ? [] : [[path, own[path]!]])));
      if (Object.keys(here).length && !signal?.aborted) await arrived(here);
      return value;
    })));
    settled.forEach((result, at) => {
      if (result.status === 'rejected') { fault = result.reason; return; }
      const reply = read(result.value);
      if (reply.need && !session.notes) need = reply.need;
      // A reply cut off or with unapplied changes keeps only what it completed.
      for (const path of wanted[asked[at]!]!) if (reply.files[path] !== undefined) files[path] = reply.files[path]!;
      report ??= reply.report;
    });
    // The others wrote without the data asked for, so every share is written again once it has been read.
    if (need) return { files: {}, whole: false, need };
  }
  // Nothing at all came back: the refusal or fault is the reader's to see.
  if (!Object.keys(files).length && fault) throw fault;
  return { files, report, whole: missing().every((share) => !share.length) };
}

/**
 * Runs a session until it is done or needs the reader. Giving it a saved session continues from the step that was
 * saved: finished steps are not paid for again.
 */
const DEAD = /Nothing happens when “/;

export async function runBuild(start: BuildSession, deps: BuilderDeps, signal?: AbortSignal): Promise<BuildSession> {
  let session: BuildSession = { ...start, question: undefined };
  if (session.status === 'done') return session;
  if (session.status === 'needs_reader' || session.status === 'cancelled') {
    // The reader chose to go on: failures met before are allowed one more attempt.
    session = { ...session, status: Object.keys(session.files).length ? 'checking' : session.plan.length ? 'writing' : 'planning', seen: [] };
  }
  const keep = async (change: Partial<BuildSession>) => {
    const was = (name: string) => session.files[name] ?? session.base?.[name];
    const held = (session.locked ?? []).filter((name) => was(name) !== undefined);
    if (change.files) change = { ...change, files: withHelpers(change.files) };
    if (change.files && held.length) change = { ...change, files: { ...change.files, ...Object.fromEntries(held.map((name) => [name, was(name)!])) } };
    session = { ...session, ...(change.status ? { writing: undefined } : {}), ...change };
    await deps.save(session);
    deps.onChange?.(session);
  };
  if (deps.watch) deps.watch.file = (path) => { if (!signal?.aborted) void keep({ writing: [...new Set([...(session.writing ?? []), path])] }); };
  const stopped = () => Boolean(signal?.aborted);
  /**
   * Looks up what a step asked to see. There is no fixed number of lookups: the builder may keep asking for as long
   * as each lookup brings something it had not seen. A lookup that finds nothing new stops and says so, since asking
   * again would only repeat it.
   */
  const lookUp = async (need: Need): Promise<boolean> => {
    if (!deps.look) {
      await keep({ status: 'needs_reader', question: 'The builder could not find what it needed to see. Name the files or give more detail.' });
      return false;
    }
    const found = await deps.look(need, session.repo, signal, session.upload?.id);
    const known = (name: string) => session.files[name] !== undefined || session.base?.[name] !== undefined;
    const fresh = Object.keys(found.files).filter((name) => !known(name));
    const freshNotes = Boolean(found.notes?.trim()) && !(session.notes ?? '').includes(found.notes!.trim());
    if (session.notes !== undefined && !fresh.length && !freshNotes) {
      await keep({ status: 'needs_reader', question: 'The builder could not find what it needed to see. Name the files or give more detail.' });
      return false;
    }
    const names = Object.keys(found.files);
    const notes = [found.notes, names.length ? 'Files now shown: ' + names.join(', ') : ''].filter(Boolean).join('\n\n') || 'Nothing was found.';
    await keep({
      notes,
      ...(names.length ? {
        base: { ...found.files, ...session.base },
        files: Object.keys(session.files).length ? { ...found.files, ...session.files } : session.files,
        repo: session.repo && { ...session.repo, outline: without(session.repo.outline, found.files) },
        ...(session.upload ? { upload: { ...session.upload, outline: without(session.upload.outline, found.files) } } : {}),
      } : {}),
    });
    return true;
  };

  try {
    while (true) {
      if (stopped()) { await keep({ status: 'cancelled' }); return session; }
      if (session.status === 'planning') {
        // A change to files that are already there needs no plan: it is one step, and the write step reads the files. Asking
        // the model for a plan first cost a whole round trip, often a minute, before a one-word change could begin.
        const changing = Boolean(session.base && Object.keys(session.base).length) && !session.repo;
        const planned = changing ? ['Make the change you asked for'] : await deps.plan(session.request, 'none', signal, session.history);
        const { plan: steps, skills, question, parts, agreement } = Array.isArray(planned) ? { plan: planned, skills: undefined, question: undefined, parts: undefined, agreement: undefined } : planned;
        // Shares are for something new: a change or a repository is written in one piece, from what is there.
        const shared = parts && !session.base && !session.repo ? { parts, agreement } : {};
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        const titles = steps.map((title) => title.trim()).filter(Boolean);
        if (!titles.length) { await keep({ status: 'needs_reader', question: 'No plan could be made from this request. Describe what should be built.' }); return session; }
        const plan: PlanStep[] = titles.map((title, index) => ({ id: 'step-' + index, title, status: index ? 'pending' : 'active' }));
        await keep({ status: 'writing', skills, ...shared, plan: [...plan, { id: CHECK_STEP, title: 'Run it and check the result', status: 'pending' }] });
      } else if (session.status === 'writing' && session.parts) {
        const { files, report, whole, need } = await writeShares(session, deps, signal, (share) => keep({ files: { ...session.files, ...share } }));
        if (stopped()) continue;
        if (need) { if (await lookUp(need)) continue; return session; }
        const done = { files, report, parts: undefined, agreement: undefined };
        if (!whole || !Object.keys(files).length) { await keep({ ...done, written: Object.keys(files).length ? Object.keys(files) : undefined }); continue; }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        await keep({ ...done, status: 'checking', plan, notes: undefined });
      } else if (session.status === 'writing') {
        const base = session.written?.length ? session.files : session.base;
        const others = session.base && !session.repo && !session.routed && !session.written?.length ? deps.projects?.() : undefined;
        const { files: written, unapplied, partial, need, question, report, turn } = read(await deps.write(session.request, session.plan.filter((step) => step.id !== CHECK_STEP).map((step) => step.title), 'none', signal, base, { ...more(session), ...(others ? { projects: others } : {}) }));
        // Nothing was written: the same request goes on with the right files, and the project first shown is untouched.
        if (turn) { await keep(deps.turnTo?.(turn) ?? { routed: true }); continue; }
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        // A change returns only what it touched; everything else stays as it was.
        const files = Object.keys(written).length || unapplied.length ? { ...base, ...written } : session.written?.length ? session.files : written;
        // The first reply says what is being made; a continuation of it does not replace that.
        if (report && !(session.written?.length && session.report)) await keep({ report });
        // A cut-off reply is continued for as long as it keeps adding files.
        if (partial && Object.keys(written).some((path) => !session.written?.includes(path))) {
          await keep({ files, written: [...new Set([...(session.written ?? []), ...Object.keys(written)])], notes: undefined });
          continue;
        }
        if (!Object.keys(files).length) { await keep({ status: 'needs_reader', question: 'No files were written. Try again, or describe the request differently.' }); return session; }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        await keep({ status: 'checking', files, plan, unapplied, notes: undefined, written: undefined });
      } else if (session.status === 'checking') {
        const { picture: _picture, ...ran } = await deps.check(session.files, signal);
        if (stopped()) continue;
        // A change that is not in the files is a failure even when what is there runs.
        const check = session.unapplied?.length ? { ...ran, failures: [...session.unapplied, ...ran.failures] } : ran;
        // A control that still does nothing after one repair is told to the reader; it never holds the build back.
        if (!check.failures.length || (session.repairs > 0 && check.failures.every((failure) => DEAD.test(failure)))) {
          await keep({ status: 'done', check: { ...check, failures: [], unchecked: [...check.failures, ...check.unchecked] }, plan: mark(session.plan, 'done') });
          return session;
        }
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
        const { files: changed, unapplied, need, question } = read(await deps.repair(session.request, session.files, before ? [AGAIN, ...failures] : failures, before ? 'high' : 'none', signal, more(session)));
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        // The same check runs again on whatever came back; unchanged files are caught there.
        await keep({ status: 'checking', files: { ...session.files, ...changed }, repairs: session.repairs + 1, unapplied, notes: undefined });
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
