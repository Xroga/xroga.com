/**
 * The build, check and repair loop of the browser builder (RFC-001). It holds no authority: the model steps, the
 * running of the site and the saving are given to it, so each can be the reader's browser or the server as the design
 * requires.
 */
import { applyModelPlan, isModelStep, noteRepair, requestTitle } from './planNotes';
import { withHelpers } from './helpers';
export type Effort = 'none' | 'high' | 'max';
export type StepStatus = 'pending' | 'active' | 'done' | 'failed';
export interface PlanStep { id: string; title: string; status: StepStatus }
export type BuildFiles = Record<string, string>;
/** What a step wrote; `unapplied` names the changes that could not be put into the files. */
export type Written = BuildFiles | { files: BuildFiles; unapplied?: string[]; partial?: boolean; report?: string; buildPlan?: string[] } | { need: Need } | { question: string };
/** What the model asked to see before writing. */
/** One look-up as the person sees it: what was asked, in the builder's own request lines, and what came back. */
export interface Lookup { asked: string[]; found: string; files: string[] }
export interface Need { read: string[]; search: string[]; web: string[]; app?: string[]; docs?: string[]; open?: string[]; skill?: string[] }
/** What a writing or repairing step is given beyond the request and the files. */
export interface More { skills?: string[]; history?: string[]; notes?: string; written?: string[]; outline?: string; part?: Share; shell?: boolean }
/** One share of a large build, written at the same time as the others. */
export interface Share { files: string[]; others: string[]; agreement: string; first: boolean }
/** Files the person attached and the chat before the request. Kept in memory only. */
export interface Given { attachments?: Array<{ url: string; name?: string; mimeType?: string }>; material?: string; others?: OtherBuild[] }
/** Another build made in the same chat, which this one may read from (to combine them) but never writes over. */
export interface OtherBuild { name: string; files: BuildFiles }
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
  /** What each of those files holds so far. Shown while the step runs and never saved. */
  live?: Record<string, string>;
  /** What the server reported about the step now running before any file appeared: the effort and how much reasoning so far. */
  reasoning?: { effort?: string; characters: number };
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
  /** The requests that led to this one, oldest first. */
  history?: string[];
  /** The builder skills that fit this request. */
  skills?: string[];
  /** What was looked up for the step being done. */
  notes?: string;
  /** The look-ups already answered in this step, so asking for the same one again is seen as going round. */
  looked?: string[];
  /** Every look-up of the whole build and what it found, so the build card can show what was read (kept short). */
  lookups?: Lookup[];
  /** Files completed by replies that were cut off. */
  written?: string[];
  /** The shares of a large new build that are still to be written, and what they agreed on. */
  parts?: string[][];
  agreement?: string;
  /** The page of a new build is written and the files it links are still to be written, at the same time. */
  shelled?: boolean;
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
}

export interface BuilderDeps {
  plan(request: string, effort: Effort, signal?: AbortSignal, history?: string[]): Promise<Planned>;
  write(request: string, plan: readonly string[], effort: Effort, signal?: AbortSignal, base?: BuildFiles, more?: More): Promise<Written>;
  /** Returns only the files it changes. */
  repair(request: string, files: BuildFiles, failures: readonly string[], effort: Effort, signal?: AbortSignal, more?: More): Promise<Written>;
  look?(need: Need, repo: BuildSession['repo'], signal?: AbortSignal): Promise<{ files: BuildFiles; notes: string }>;
  check(files: BuildFiles, signal?: AbortSignal): Promise<CheckResult>;
  save(session: BuildSession): Promise<void>;
  onChange?(session: BuildSession): void;
  /** The loop sets `file` to hear each file's name as the model starts writing it. */
  watch?: { file?: (path: string) => void; text?: (path: string, add: string) => void; plan?: (steps: string[]) => void; reasoning?: (note: { effort?: string; characters?: number }) => void };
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

const read = (written: Written): { files: BuildFiles; unapplied: string[]; partial: boolean; need?: Need; question?: string; report?: string; buildPlan?: string[] } => {
  const reply = written as { files?: unknown; unapplied?: string[]; partial?: boolean; need?: Need; question?: unknown; report?: string; buildPlan?: string[] };
  if (typeof reply.question === 'string' && !reply.files) return { files: {}, unapplied: [], partial: false, question: reply.question };
  if (reply.need && typeof reply.need === 'object') return { files: {}, unapplied: [], partial: false, need: reply.need };
  return reply.files && typeof reply.files === 'object'
    ? { files: reply.files as BuildFiles, unapplied: reply.unapplied ?? [], partial: Boolean(reply.partial), report: reply.report, buildPlan: reply.buildPlan }
    : { files: written as BuildFiles, unapplied: [], partial: false };
};

const more = (session: BuildSession): More => Object.fromEntries(Object.entries({
  skills: session.skills, history: session.history, notes: session.notes, written: session.written, outline: session.repo?.outline,
}).filter(([, value]) => value && value.length));

/** Files that were looked up are no longer listed as unread. */
const without = (outline: string | undefined, files: BuildFiles) =>
  outline?.split(/\n(?=- )/).filter((entry) => !(entry.slice(2).split('\n')[0]! in files)).join('\n');

const AGAIN = 'This problem was still there after the last repair. Find its real cause and fix it a different way. If the code is right for the real platform, the preview may be unable to run that call: write it another way that behaves the same.';
/** A problem that outlives two repairs gets a different method each time. The build is never given up. */
const METHODS = [
  'Throw away the part that fails and write it again from scratch with a simpler design. Return the whole file, not edits.',
  'Do it with a different technique altogether: another API, another library or plain platform code, and drop what has been failing.',
  'Before writing, look up current documentation or a working example for exactly this problem with a need block, then follow what it shows.',
  'Assume the earlier diagnosis was wrong. Read every file from the start, trace how the failing behaviour is reached, and fix the first place it goes wrong, even outside the reported spot.',
];
/** What a repair is told about the times the same problem has already been met. */
export const approach = (met: number): string[] => (met < 1 ? [] : met === 1 ? [AGAIN]
  : [`${met} repairs have left this problem in place. ${METHODS[(met - 2) % METHODS.length]}`]);

function mark(plan: PlanStep[], status: StepStatus, only?: (step: PlanStep) => boolean): PlanStep[] {
  return plan.map((step) => (!only || only(step) ? { ...step, status } : step));
}

/**
 * Writes the shares at the same time. Each keeps only its own files. Whatever a share did not deliver is left to the
 * ordinary writing step, which continues from the files that are there.
 */
async function writeShares(session: BuildSession, deps: BuilderDeps, signal: AbortSignal | undefined, arrived: (files: BuildFiles) => Promise<unknown>): Promise<{ files: BuildFiles; report?: string; whole: boolean; need?: Need }> {
  const parts = session.parts!;
  const titles = session.plan.filter(isModelStep).map((step) => step.title);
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
    const settled = await atOnce(asked, (index) => deps.write(session.request, titles, 'none', signal, undefined, {
      ...more(session),
      part: { files: wanted[index]!, others: parts.flat().filter((path) => !wanted[index]!.includes(path)), agreement: session.agreement ?? '', first: index === 0 },
    }).then(async (value) => {
      // A share is shown as soon as it is written, without waiting for the others.
      const own = read(value).files;
      const here = Object.fromEntries(wanted[index]!.flatMap((path) => (own[path] === undefined ? [] : [[path, own[path]!]])));
      if (Object.keys(here).length && !signal?.aborted) await arrived(here);
      return value;
    }));
    settled.forEach((result, at) => {
      if (result.status === 'rejected') { fault = result.reason; return; }
      const reply = read(result.value);
      if (reply.need) need = reply.need;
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
 * The modules a framework project's own code imports by a relative path that nobody has written yet (an unwritten
 * component, page or stylesheet), named as the importer would: the same kind of file, beside it or in the folder asked for.
 */
export function importedFiles(files: BuildFiles): string[] {
  const have = (name: string) => Object.keys(files).includes(name);
  const found: string[] = [];
  for (const [from, code] of Object.entries(files)) {
    if (!/\.(?:tsx?|jsx?|mjs)$/.test(from) || /\.test\./.test(from)) continue;
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
    for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'](\.{1,2}\/[^"'?#]+)["']/g)) {
      const parts = (dir ? dir.split('/') : []).concat(match[1]!.split('/'));
      const out: string[] = [];
      for (const part of parts) { if (part === '.' || part === '') continue; if (part === '..') out.pop(); else out.push(part); }
      const target = out.join('/');
      if (!target || !/^[A-Za-z0-9_.@\-/]{1,120}$/.test(target)) continue;
      const withExtension = /\.[A-Za-z0-9]{1,5}$/.test(target.split('/').pop()!);
      const ext = from.match(/\.(tsx|ts|jsx|js|mjs)$/)![1]!;
      const candidates = withExtension && !/\.(?:tsx?|jsx?|mjs)$/.test(target) ? [target] : [target, ...['tsx', 'ts', 'jsx', 'js', 'mjs'].map((e) => `${target}.${e}`), ...['tsx', 'ts', 'jsx', 'js'].map((e) => `${target}/index.${e}`)];
      if (!candidates.some((name) => have(name) || withHelpers(files)[name] !== undefined)) found.push(withExtension ? target : `${target}.${ext === 'ts' || ext === 'js' || ext === 'mjs' ? ext : ext === 'jsx' ? 'jsx' : 'tsx'}`);
    }
  }
  return [...new Set(found)];
}

/** The files a page links by name (its scripts first, then its stylesheets), as the reader's browser would ask for them. */
export function linkedFiles(page: string): string[] {
  const local = (pattern: RegExp) => Array.from(page.matchAll(pattern), (match) => match[1]!.replace(/^\.?\//, '').split(/[?#]/)[0]!)
    .filter((name) => /^[A-Za-z0-9_.@\-/]{1,120}$/.test(name) && !name.includes('..') && !/^[a-z]+:|^\/\//i.test(name));
  const scripts = local(/<script\b[^>]*\bsrc=["']([^"']+?\.(?:js|mjs))(?:[?#][^"']*)?["']/gi).filter((name) => name !== 'xroga.test.js');
  const styles = local(/<link\b[^>]*\bhref=["']([^"']+?\.css)(?:[?#][^"']*)?["']/gi);
  return [...new Set([...scripts, ...styles])];
}

/**
 * The page of a new build is written first. The files it links are then written at the same time, each by a writer
 * that reads the page, so the page is what they agree on. Whatever one did not deliver is left to the ordinary writing
 * step, which continues from the files that are there.
 */
async function writeLinked(session: BuildSession, wanted: string[], deps: BuilderDeps, signal: AbortSignal | undefined, arrived: (files: BuildFiles) => Promise<unknown>): Promise<{ files: BuildFiles; report?: string; need?: Need }> {
  const titles = session.plan.filter(isModelStep).map((step) => step.title);
  const page = session.files['index.html'] ?? '';
  // One writer for each file. Only the request format ends this (a call names at most 119 other files), so a build of
  // more files than that shares them out evenly among that many writers.
  const writers = Math.min(wanted.length, 100);
  const groups: string[][] = Array.from({ length: writers }, () => []);
  wanted.forEach((name, at) => groups[at % writers]!.push(name));
  const shares = groups.filter((share) => share.length);
  const agreement = page
    ? `The page index.html is already written and is the agreement. Use exactly its ids, class names, structure and the file names it links, and write nothing it does not use. Its full text:\n${page}`
    : `These files are already written and are the agreement: ${Object.keys(session.files).join(', ')}. Use exactly the names, exports, props and types they import from the files you write, and write nothing they do not use. Their full text:\n${Object.entries(session.files).map(([name, code]) => `## ${name}\n${code}`).join('\n\n')}`;
  const files: BuildFiles = {};
  let report: string | undefined;
  let fault: unknown;
  let need: Need | undefined;
  const settled = await atOnce(shares.map((_, index) => index), (index) => deps.write(session.request, titles, 'none', signal, undefined, {
    ...more(session),
    part: { files: shares[index]!, others: ['index.html', ...shares.flat().filter((name) => !shares[index]!.includes(name))], agreement, first: index === 0 },
  }).then(async (value) => {
    const own = read(value).files;
    // The first share also writes the checks; every other file stays with its own writer.
    const here = Object.fromEntries(Object.keys(own).filter((name) => shares[index]!.includes(name) || (index === 0 && name === 'xroga.test.js')).map((name) => [name, own[name]!]));
    if (Object.keys(here).length && !signal?.aborted) await arrived(here);
    return value;
  }));
  settled.forEach((result, at) => {
    if (result.status === 'rejected') { fault = result.reason; return; }
    const reply = read(result.value);
    if (reply.need) need = reply.need;
    for (const name of Object.keys(reply.files)) if (shares[at]!.includes(name) || (at === 0 && name === 'xroga.test.js')) files[name] = reply.files[name]!;
    report ??= reply.report;
  });
  if (need) return { files: {}, need };
  if (!Object.keys(files).length && fault) throw fault;
  return { files, report };
}

/**
 * Runs every item at the same time and collects each outcome, like Promise.allSettled. There is no fixed number of writers:
 * the server holds no per-account limit, and the provider paces every caller of the shared key itself (a 429 with its
 * Retry-After pauses them and they resume), so a large build starts all of its parts together.
 */
async function atOnce<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  return Promise.allSettled(items.map((item) => run(item)));
}

/**
 * Runs a session until it is done or needs the reader. Giving it a saved session continues from the step that was
 * saved: finished steps are not paid for again.
 */
const DEAD = /Nothing happens when “/;

/** A check the builder wrote for itself. It can be wrong, so after two repairs it is told to the reader as a note and never holds the build back. */
const OWN_CHECK = /^The check “/;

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
    session = { ...session, ...(change.status || change.files ? { writing: change.status ? undefined : session.writing, reasoning: change.status ? undefined : session.reasoning, live: undefined } : {}), ...change };
    await deps.save({ ...session, live: undefined });
    deps.onChange?.(session);
  };
  if (deps.watch) deps.watch.file = (path) => { if (!signal?.aborted) void keep({ writing: [...new Set([...(session.writing ?? []), path])] }); };
  // The text of a file as it is written is for the screen only: it is not saved, and the finished file replaces it.
  if (deps.watch) deps.watch.text = (path, add) => {
    if (signal?.aborted) return;
    session = { ...session, live: { ...session.live, [path]: (session.live?.[path] ?? '') + add } };
    deps.onChange?.(session);
  };
  if (deps.watch) deps.watch.plan = (steps) => { if (!signal?.aborted) void keep({ plan: applyModelPlan(session.plan, steps) }); };
  if (deps.watch) deps.watch.reasoning = (note) => { if (!signal?.aborted) void keep({ reasoning: { effort: note.effort ?? session.reasoning?.effort, characters: note.characters ?? session.reasoning?.characters ?? 0 } }); };
  const stopped = () => Boolean(signal?.aborted);
  /**
   * Every new look-up a step asks for is answered, as many as the work needs. Going round is what stops it, as in the
   * OpenHands stuck detector: the same look-up asked again gets one reminder that it is already shown, and asked a third
   * time it is the person who is asked, since repeating it would only spend more.
   */
  const lookUp = async (need: Need): Promise<boolean> => {
    if (!deps.look) {
      await keep({ status: 'needs_reader', question: 'The builder could not find what it needed to see. Name the files or give more detail.' });
      return false;
    }
    const key = JSON.stringify(Object.entries(need).filter(([, value]) => Array.isArray(value) && value.length).map(([name, value]) => [name, [...(value as string[])].map((v) => v.trim().toLowerCase()).sort()]).sort());
    const looked = session.looked ?? [];
    if (looked.includes(key)) {
      if (looked.filter((seen) => seen === key).length > 1) {
        await keep({ status: 'needs_reader', question: 'The builder kept asking for the same thing it had already been shown. Say what is missing, or name the files or details it should use.' });
        return false;
      }
      await keep({ looked: [...looked, key], notes: (session.notes ? session.notes + '\n\n' : '') + 'You asked for this again and it is already shown above. Write the work now from what is shown, or ask for something different.' });
      return true;
    }
    const found = await deps.look(need, session.repo, signal);
    const names = Object.keys(found.files);
    const notes = [found.notes, names.length ? 'Files now shown: ' + names.join(', ') : ''].filter(Boolean).join('\n\n') || 'Nothing was found.';
    const asked = Object.entries(need).flatMap(([kind, value]) => (Array.isArray(value) ? value.map((item) => `${kind}: ${String(item).slice(0, 200)}`) : []));
    await keep({
      lookups: [...(session.lookups ?? []), { asked, found: notes.slice(0, 4_000), files: names }].slice(-40),
      looked: [...looked, key],
      notes: (session.notes ? session.notes + '\n\n' : '') + notes,
      ...(names.length ? {
        base: { ...found.files, ...session.base },
        files: Object.keys(session.files).length ? { ...found.files, ...session.files } : session.files,
        repo: session.repo && { ...session.repo, outline: without(session.repo.outline, found.files) },
      } : {}),
    });
    return true;
  };

  try {
    while (true) {
      if (stopped()) { await keep({ status: 'cancelled' }); return session; }
      if (session.status === 'planning') {
        // No call is spent on a plan: the first reply writes the work, or asks its one question when the request names
        // nothing to make. A planning call held every build back before its first line of code.
        const changing = Boolean(session.base && Object.keys(session.base).length);
        const plan: PlanStep[] = [{ id: 'step-0', title: requestTitle(session.request, changing), status: 'active' }];
        await keep({ status: 'writing', plan: [...plan, { id: CHECK_STEP, title: 'Run it and check the result', status: 'pending' }] });
      } else if (session.status === 'writing' && session.parts) {
        const { files, report, whole, need } = await writeShares(session, deps, signal, (share) => keep({ files: { ...session.files, ...share } }));
        if (stopped()) continue;
        if (need) { if (await lookUp(need)) continue; return session; }
        const done = { files, report, parts: undefined, agreement: undefined };
        if (!whole || !Object.keys(files).length) { await keep({ ...done, written: Object.keys(files).length ? Object.keys(files) : undefined }); continue; }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        await keep({ ...done, status: 'checking', plan, notes: undefined, looked: undefined });
      } else if (session.status === 'writing' && session.shelled && !session.written?.length) {
        const wanted = [...new Set([...linkedFiles(session.files['index.html'] ?? ''), ...importedFiles(session.files)])].filter((name) => withHelpers(session.files)[name] === undefined);
        const { files, report, need } = wanted.length ? await writeLinked(session, wanted, deps, signal, (share) => keep({ files: { ...session.files, ...share } })) : { files: {}, report: undefined, need: undefined };
        if (stopped()) continue;
        if (need) { if (await lookUp(need)) continue; return session; }
        const all = { ...session.files, ...files };
        const left = wanted.filter((name) => withHelpers(all)[name] === undefined);
        if (report) await keep({ report });
        if (left.length) { await keep({ files: all, written: Object.keys(all), shelled: undefined }); continue; }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        await keep({ files: all, status: 'checking', plan, shelled: undefined, notes: undefined, looked: undefined, written: undefined });
      } else if (session.status === 'writing') {
        const fresh = !session.written?.length && !session.shelled && !session.repo && !Object.keys(session.base ?? {}).length && !Object.keys(session.files).length;
        const base = session.written?.length ? session.files : session.base;
        const { files: written, unapplied, partial, need, question, report, buildPlan } = read(await deps.write(session.request, session.plan.filter(isModelStep).map((step) => step.title), 'none', signal, base, fresh ? { ...more(session), shell: true } : more(session)));
        // The plan normally arrives while the files are written; a reply that carried it only at the end sets it here.
        if (buildPlan?.length) await keep({ plan: applyModelPlan(session.plan, buildPlan) });
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        // A change returns only what it touched; everything else stays as it was.
        const files = Object.keys(written).length || unapplied.length ? { ...base, ...written } : session.written?.length ? session.files : written;
        // The first reply says what is being made; a continuation of it does not replace that.
        if (report && !(session.written?.length && session.report)) await keep({ report });
        // A large new build is cut off by its length with the page written and its files not: those files are written at the
        // same time from that page, as for any new page, instead of one after another.
        if (partial && fresh && !unapplied.length && /<\/html>/i.test(files['index.html'] ?? '') && linkedFiles(files['index.html'] ?? '').some((name) => withHelpers(files)[name] === undefined)) {
          await keep({ files, shelled: true });
          continue;
        }
        // A cut-off reply is continued for as long as it keeps adding files.
        if (partial && Object.keys(written).some((path) => !session.written?.includes(path))) {
          await keep({ files, written: [...new Set([...(session.written ?? []), ...Object.keys(written)])], notes: undefined, looked: undefined });
          continue;
        }
        if (!Object.keys(files).length) { await keep({ status: 'needs_reader', question: 'No files were written. Try again, or describe the request differently.' }); return session; }
        // The page links files that are not written yet: they are written now, at the same time.
        if (fresh && !unapplied.length && (linkedFiles(files['index.html'] ?? '').some((name) => withHelpers(files)[name] === undefined) || importedFiles(files).length)) {
          await keep({ files, shelled: true });
          continue;
        }
        const plan = mark(mark(session.plan, 'done', (step) => step.id !== CHECK_STEP), 'active', (step) => step.id === CHECK_STEP);
        // A change that leaves every file as it was has not been made (the OpenHands empty-patch critic): it is a failure to
        // repair, never a finished build.
        const before = session.base ?? {};
        const nothingChanged = !fresh && Object.keys(before).length > 0 && Object.keys(files).length === Object.keys(before).length
          && Object.entries(files).every(([path, text]) => before[path] === text);
        const missed = nothingChanged && !unapplied.length ? [...unapplied, 'The reply changed no file, so the change that was asked for has not been made. Make it in the files.'] : unapplied;
        await keep({ status: 'checking', files, plan, unapplied: missed, notes: undefined, looked: undefined, written: undefined });
      } else if (session.status === 'checking') {
        const { picture: _picture, ...ran } = await deps.check(session.files, signal);
        if (stopped()) continue;
        // A change that is not in the files is a failure even when what is there runs.
        const check = session.unapplied?.length ? { ...ran, failures: [...session.unapplied, ...ran.failures] } : ran;
        // A control that still does nothing after one repair is told to the reader; it never holds the build back.
        if (!check.failures.length || (session.repairs > 0 && check.failures.every((failure) => DEAD.test(failure))) || (session.repairs >= 2 && check.failures.every((failure) => OWN_CHECK.test(failure) || DEAD.test(failure)))) {
          await keep({ status: 'done', check: { ...check, failures: [], unchecked: [...check.failures, ...check.unchecked] }, plan: mark(session.plan, 'done') });
          return session;
        }
        const met = fingerprint([...check.failures].sort()) + '|' + fingerprint(sorted(session.files));
        // The reader is never asked to repair anything. A repair that changed nothing is tried again with a different method
        // (see approach). Only after every method has been tried twice over is the problem reported as an open note, not as a task.
        // A problem that three repairs in a row left in place, whatever they changed, is not going to be removed by a fourth: the page
        // already opens and runs, so it is shown with the problem noted instead of the reader waiting on it for an hour.
        const same = fingerprint([...check.failures].sort()) + '|';
        if (session.repairs >= 3 && session.seen.slice(-3).every((earlier) => earlier.startsWith(same))) {
          await keep({ status: 'done', check: { ...check, failures: [], unchecked: [...check.failures, ...check.unchecked] }, plan: mark(session.plan, 'done') });
          return session;
        }
        // Repairs that swap between two problems (fixing A brings back B, fixing B brings back A) are going round, as the OpenHands
        // stuck detector finds by an alternating pattern: after three such swings the build is shown with both problems noted.
        const problems = [...session.seen, met].map((earlier) => earlier.slice(0, earlier.indexOf('|') + 1)).slice(-6);
        if (problems.length === 6 && problems[0] !== problems[1] && problems.every((one, index) => one === problems[index % 2])) {
          await keep({ status: 'done', check: { ...check, failures: [], unchecked: [...check.failures, ...check.unchecked] }, plan: mark(session.plan, 'done') });
          return session;
        }
        if (session.seen.filter((earlier) => earlier === met).length >= 2 * METHODS.length) {
          await keep({ status: 'done', check: { ...check, failures: [], unchecked: [...check.failures, ...check.unchecked] }, plan: mark(session.plan, 'done') });
          return session;
        }
        await keep({ status: 'repairing', check, seen: [...session.seen, met], plan: noteRepair(session.plan, check.failures, session.repairs + 1) });
      } else {
        const failures = session.check?.failures ?? [];
        // The same problem met on different files: the earlier fix did not work.
        const before = session.seen.slice(0, -1).filter((met) => met.startsWith(fingerprint([...failures].sort()) + '|')).length;
        const { files: changed, unapplied, need, question } = read(await deps.repair(session.request, session.files, [...approach(before), ...failures], before > 3 ? 'max' : before > 1 ? 'high' : 'none', signal, more(session)));
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        // The same check runs again on whatever came back; unchanged files are caught there.
        await keep({ status: 'checking', files: { ...session.files, ...changed }, repairs: session.repairs + 1, unapplied, notes: undefined, looked: undefined });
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
