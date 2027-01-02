/**
 * The build, check and repair loop of the browser builder (RFC-001). It holds no authority: the model steps, the
 * running of the site and the saving are given to it, so each can be the reader's browser or the server as the design
 * requires.
 */
import { lineBroke } from '../chatRunControl';
import { applyModelPlan, isModelStep, noteHunt, noteLook, noteRepair, requestTitle } from './planNotes';
import { withHelpers } from './helpers';
import { withModels } from '../model3d/modelModule';
import { messageOf } from './places';
import { DESKTOP_SHOT, PHONE_SHOT, shots } from './shots';
export type Effort = 'none' | 'high' | 'max';
export type StepStatus = 'pending' | 'active' | 'done' | 'failed';
export interface PlanStep { id: string; title: string; status: StepStatus }
export type BuildFiles = Record<string, string>;
/** What a step wrote; `unapplied` names the changes that could not be put into the files. */
export type Written = BuildFiles | { files: BuildFiles; removed?: string[]; unapplied?: string[]; partial?: boolean; report?: string; buildPlan?: string[]; everywhere?: Everywhere } | { need: Need } | { question: string } | { planFirst: true } | Turn;
/** The request is about another project of this chat, or a new one; "use" asks to see that project's files as well. */
export interface Turn { project: number | 'new'; use?: boolean }
/** What the model asked to see before writing. */
/** One look-up as the person sees it: what was asked, in the builder's own request lines, and what came back. */
export interface Lookup { asked: string[]; found: string; files: string[] }
export interface Need { read: string[]; search: string[]; web: string[]; app?: string[]; docs?: string[]; open?: string[]; skill?: string[]; database?: string[]; /** Asked for, and not part of this lookup. */ over?: string[] }
/** A rename or rewrite rule that also belongs in the files of the repository the model was not shown. */
export interface Everywhere { renames: Array<[string, string]>; rewrites: Array<{ search: string; replace: string; only?: string[]; found: number }>; /** Files that moved, whose importers have to follow. */ moves?: Array<[string, string]>; /** Edits to files of which only a part was shown. */ edits?: Array<{ path: string; search: string; replace: string }> }
/** What it changed there: each file before and after, what could not be done, and what is worth knowing. */
export interface Across { before: BuildFiles; after: BuildFiles; problems: string[]; notes: string[] }
/** What a writing or repairing step is given beyond the request and the files. */
export interface More { skills?: string[]; history?: string[]; notes?: string; written?: string[]; outline?: string; part?: Share; shell?: boolean; projects?: string[]; /** This change may ask to be planned before it is written. */ mayPlan?: boolean }
/** One share of a large build, written at the same time as the others. */
export interface Share { files: string[]; others: string[]; agreement: string; first: boolean }
/** Files the person attached and the chat before the request. Kept in memory only. */
export interface Given { attachments?: Array<{ url: string; name?: string; mimeType?: string }>; material?: string; others?: OtherBuild[] }
/** Another build made in the same chat, which this one may read from (to combine them) but never writes over. */
export interface OtherBuild { name: string; files: BuildFiles }
export type Planned = string[] | { plan: string[]; skills?: string[]; question?: string; parts?: string[][]; agreement?: string; depth?: Effort };
/** What the planner is shown when the project already exists. */
export interface PlanFor { files?: BuildFiles; outline?: string; notes?: string; repository?: boolean }

export interface CheckResult {
  /** Problems that stop the build from being called done, each a plain sentence. */
  failures: string[];
  /** What was really tried, for the reader. */
  checked: string[];
  /** What could not be tried here. */
  unchecked: string[];
  /** Of those, faults a change to the files can remove. They are fixed before the build is finished, not only told. */
  improve?: string[];
  /** How many problems were still there when the repairs stopped. */
  unresolved?: number;
  /** How the page looked on a phone screen, as a JPEG data address. Used for the review and never saved. */
  picture?: string;
  /** What one frame of the running game cost on this computer, when it was timed. */
  frameMs?: number;
}


export type BuildStatus = 'planning' | 'writing' | 'checking' | 'repairing' | 'done' | 'needs_reader' | 'cancelled';

export interface BuildSession {
  /** The build of the same product that has to finish first, because this one starts from its files. */
  after?: string;
  /** Files the model has started writing in the step now running. */
  writing?: string[];
  /** What each of those files holds so far. Shown while the step runs and never saved. */
  live?: Record<string, string>;
  /** What the server reported about the step now running before any file appeared: the effort and how much reasoning so far. */
  reasoning?: { effort?: string; characters: number; again?: number };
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
  /** The person chose not to download the model that makes pictures, so the app has none from it. */
  noPhotos?: boolean;
  /** The requests that led to this one that are sent with it, oldest first. */
  history?: string[];
  /** Every earlier request, when more were made than are sent, so a later one can still recall any of them. */
  all?: string[];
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
  /** Files of the repository changed only by a rule. They are part of the change, and are not sent to the model unless it asks. */
  far?: string[];
  /** Files this change or an earlier one took away. They leave the repository or ZIP when it is saved. */
  removed?: string[];
  /** What the person should know about a change that reached the rest of the repository. */
  reach?: string[];
  /** The shares of a large new build that are still to be written, and what they agreed on. */
  parts?: string[][];
  agreement?: string;
  /** How hard the plan judged this work to need thinking about: it is written at this effort, and repaired at it or above. */
  depth?: Effort;
  /** This change was planned before it was written, so it is not asked about again. */
  designed?: boolean;
  /** The page of a new build is written and the files it links are still to be written, at the same time. */
  shelled?: boolean;
  /** What the model wrote to the person about what it made. */
  report?: string;
  /** Set while the files shown are the ones from before this change. */
  undone?: boolean;
  /** The files before each change the person made, and those stepped back from. Kept on their device. */
  past?: BuildFiles[];
  future?: BuildFiles[];
  /** The state with the fewest problems so far: a repair that only adds problems to it is taken back. */
  best?: { files: BuildFiles; removed?: string[]; failures: string[] };
  /** When the finished build was first run. Repairing and improving it has a limit of time from here. */
  firstCheckedAt?: number;
  /** When the work last ended, completed or not; cleared when it starts again. */
  finishedAt?: number;
  /** Set once the finished game has been looked at: `looks` counts the reviews bought, `good` is the best working state so far. */
  art?: { looks: number; asked?: string[]; owed?: string; good?: { files: BuildFiles; removed?: string[]; failures: string[]; check: CheckResult; size: number } };
  /** Problems the project had before this change, found out once something still fails after a repair. */
  already?: string[];
  /** Errors the finished preview raised that were already sent back for repair. */
  healed?: string[];
  /** Files the person locked (as bolt.diy locks them): no reply may change them. */
  locked?: string[];
  /** The first build of the product this belongs to. One chat may hold several, and a change stays with its own. */
  project?: string;
  /** Set once nothing more can be answered about which project is meant, so it is not asked again. */
  routed?: boolean;
}

/** The build with what the person added while it ran: one request, planned and written together. */
export function withAdded(session: BuildSession, words: readonly string[]): BuildSession {
  const written = Object.keys(session.files);
  return {
    ...session,
    request: `${session.request}\n\nAdded by the person while this was being built (part of the same work):\n${words.map((one) => `- ${one}`).join('\n')}`,
    parts: undefined, agreement: undefined, shelled: undefined, art: undefined, best: undefined, already: undefined, question: undefined, seen: [], firstCheckedAt: undefined,
    // Nothing written yet: both are planned as one. Otherwise the work goes on from the files there are.
    ...(written.length ? { status: 'writing' as const, written, designed: false } : { status: 'planning' as const, plan: [] }),
    // The added words show as their own steps in the plan, so the person sees they are part of this work.
    ...(written.length && session.plan.length ? { plan: [
      ...session.plan.filter((step) => step.id !== CHECK_STEP),
      ...words.map((title, index) => ({ id: `step-added-${session.plan.length}-${index}`, title, status: 'pending' as const })),
      ...session.plan.filter((step) => step.id === CHECK_STEP).map((step) => ({ ...step, status: 'pending' as const })),
    ] } : {}),
  };
}

export interface BuilderDeps {
  /** Words the person sent while this build runs. */
  added?: { take(): string[]; waiting(): boolean };
  plan(request: string, effort: Effort, signal?: AbortSignal, history?: string[], about?: PlanFor): Promise<Planned>;
  write(request: string, plan: readonly string[], effort: Effort, signal?: AbortSignal, base?: BuildFiles, more?: More): Promise<Written>;
  /** Returns only the files it changes. */
  repair(request: string, files: BuildFiles, failures: readonly string[], effort: Effort, signal?: AbortSignal, more?: More): Promise<Written>;
  /** The chat's other projects, when the request may be about one of them; undefined when that is already settled. */
  projects?(): string[] | undefined;
  /** What the session becomes when the request is about another project, a new one, or needs another one's files.
   *  Undefined when that was already done or there is no such project, which ends the asking. */
  turnTo?(turn: Turn): Partial<BuildSession> | undefined | Promise<Partial<BuildSession> | undefined>;
  look?(need: Need, repo: BuildSession['repo'], signal?: AbortSignal, upload?: string): Promise<{ files: BuildFiles; notes: string }>;
  /** Takes a rename or a rewrite rule to the files of the repository that are not among `shown`. `held` are those an earlier rule changed, as they are now. */
  across?(change: Everywhere, repo: BuildSession['repo'], shown: string[], held: BuildFiles, signal?: AbortSignal, upload?: string): Promise<Across>;
  /** Makes the pictures, sound and video the code asks for and puts them into the files (assets.ts). */
  assets?(files: BuildFiles, signal?: AbortSignal, onMaking?: (name: string) => void): Promise<{ files: BuildFiles; failures: string[] }>;
  check(files: BuildFiles, signal?: AbortSignal): Promise<CheckResult>;
  /** The running game on a desktop screen, as a JPEG data address; undefined when it cannot be pictured. */
  picture?(files: BuildFiles, signal?: AbortSignal, timed?: (frameMs: number) => void): Promise<string | undefined>;
  /** What looks wrong in that picture, as code changes; [] when it looks right or nothing can judge it. */
  review?(request: string, files: BuildFiles, picture: string, signal?: AbortSignal, history?: string[]): Promise<string[]>;
  save(session: BuildSession): Promise<void>;
  onChange?(session: BuildSession): void;
  /** The loop sets `file` to hear each file's name as the model starts writing it. */
  watch?: { file?: (path: string) => void; text?: (path: string, add: string) => void; plan?: (steps: string[]) => void; reasoning?: (note: { effort?: string; characters?: number; again?: number }) => void };
}

export { newBuildSession } from './newSession';

/** A small, stable fingerprint; it only has to tell two states of one session apart. */
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36) + ':' + text.length;
}

const sorted = (files: BuildFiles) => Object.keys(files).sort().map((path) => [path, files[path]]);

const LIVE_DRAW_MS = 200;
const CHECK_STEP = 'check';

const none = { files: {}, removed: [], unapplied: [], partial: false };
const read = (written: Written): { files: BuildFiles; removed: string[]; unapplied: string[]; partial: boolean; need?: Need; question?: string; report?: string; buildPlan?: string[]; turn?: Turn; planFirst?: boolean; everywhere?: Everywhere } => {
  const reply = written as { files?: unknown; removed?: string[]; unapplied?: string[]; partial?: boolean; need?: Need; question?: unknown; report?: string; buildPlan?: string[]; project?: unknown; use?: unknown; planFirst?: unknown; everywhere?: Everywhere };
  if (typeof reply.question === 'string' && !reply.files) return { ...none, question: reply.question };
  if ((reply.project === 'new' || typeof reply.project === 'number') && !reply.files) return { ...none, turn: { project: reply.project, use: reply.use === true } };
  if (reply.need && typeof reply.need === 'object') return { ...none, need: reply.need };
  if (reply.planFirst === true && !reply.files) return { ...none, planFirst: true };
  return reply.files && typeof reply.files === 'object'
    ? { files: reply.files as BuildFiles, removed: reply.removed ?? [], unapplied: reply.unapplied ?? [], partial: Boolean(reply.partial), report: reply.report, buildPlan: reply.buildPlan, everywhere: reply.everywhere }
    : { ...none, files: written as BuildFiles };
};

const more = (session: BuildSession): More => Object.fromEntries(Object.entries({
  skills: session.skills, ...(session.depth ? { effort: session.depth } : {}), history: session.history, notes: session.notes, written: session.written, outline: session.repo?.outline ?? session.upload?.outline,
}).filter(([, value]) => value && value.length));

/** What one lookup runs of each kind, as the server allows. */
const ROOM = { read: 100, search: 20, web: 9, app: 12, docs: 24, open: 20, database: 1, skill: 30 } as const;
type Kind = keyof typeof ROOM;
const KINDS = Object.keys(ROOM) as Kind[];
/** The most text of files that one step's lookups bring in without the model asking again. */
const LOOKED_CHARS = 600_000;
/** The same request written with other spacing or capitals is the same request. A path or a repository is taken exactly. */
const nameOf = (kind: Kind, item: string) => kind + ': ' + (kind === 'read' || kind === 'open' ? item.trim() : item.trim().replace(/\s+/g, ' ').toLowerCase());

/** Everything a step asked to see that it has not seen, in lookups the server has room for. */
export function lookups(need: Need, looked: readonly string[] = []): Need[] {
  const items = [...KINDS.flatMap((kind) => (need[kind] ?? []).map((item) => [kind, item] as const)),
    ...(need.over ?? []).flatMap((line) => { const [, kind, item] = /^(\w+): ([\s\S]+)$/.exec(line) ?? []; return KINDS.includes(kind as Kind) ? [[kind as Kind, item!] as const] : []; })];
  const met = new Set(looked), wanted: Record<Kind, string[]> = { read: [], search: [], web: [], app: [], docs: [], open: [], database: [], skill: [] };
  for (const [kind, item] of items) if (!met.has(nameOf(kind, item))) { met.add(nameOf(kind, item)); wanted[kind].push(item); }
  const rounds = Math.max(0, ...KINDS.map((kind) => Math.ceil(wanted[kind].length / ROOM[kind])));
  return Array.from({ length: rounds }, (_, round) => {
    const of = (kind: Kind) => wanted[kind].slice(round * ROOM[kind], (round + 1) * ROOM[kind]);
    return { read: of('read'), search: of('search'), web: of('web'), ...Object.fromEntries((['app', 'docs', 'open', 'database', 'skill'] as const).flatMap((kind) => (of(kind).length ? [[kind, of(kind)]] : []))) };
  });
}

const HAVE_ALL = 'You asked again for what is already shown here. Nothing more can be looked up for it: do the work now with what there is, and say plainly in the app what is not known.';

/** Files that were looked up are no longer listed as unread. */
const without = (outline: string | undefined, files: BuildFiles) =>
  outline?.split(/\n(?=- )/).filter((entry) => !(entry.slice(2).split('\n')[0]! in files)).join('\n');

const TAKEN_BACK = 'The last repair removed none of these problems and caused new ones, so it was taken back and the files are as they were before it. Do not make that change again. It caused: ';
const AGAIN = 'This problem was still there after the last repair. Find its real cause and fix it a different way. If the code is right for the real platform, the preview may be unable to run that call: write it another way that behaves the same.';
/** A problem that outlives two repairs gets a different method each time. The build is never given up. */
/** How long a build that already runs may go on being repaired before it is shown as it is. */
export const REPAIR_TIME_MS = 10 * 60_000;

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
  // A share that was finished before a reload or a lost connection is kept: only the missing ones are written.
  const files: BuildFiles = Object.fromEntries(parts.flat().flatMap((path) => (session.files[path] === undefined ? [] : [[path, session.files[path]!]])));
  let fault: unknown;
  let need: Need | undefined;
  const missing = () => parts.map((share) => share.filter((path) => files[path] === undefined));
  const over = new AbortController();
  const end = () => over.abort(signal?.reason);
  if (signal?.aborted) end(); else signal?.addEventListener('abort', end, { once: true });
  const reports: Array<string | undefined> = [];
  await Promise.all(parts.map(async (share, index) => {
    // A share that fell short is asked once more, for just what it still lacks, at once: it does not wait for the others.
    for (let round = 0; round < 2; round++) {
      const wanted = share.filter((path) => files[path] === undefined);
      if (!wanted.length || over.signal.aborted) return;
      try {
        const reply = read(await deps.write(session.request, titles, 'none', over.signal, undefined, {
          ...more(session),
          part: { files: wanted, others: parts.flat().filter((path) => !wanted.includes(path)), agreement: session.agreement ?? '', first: index === 0 },
        }));
        if (need || signal?.aborted) return;
        // The others are writing without the data asked for, and every share is written again once it has been read, so
        // they stop now instead of being waited for.
        if (reply.need) { need = reply.need; end(); return; }
        // A reply cut off or with unapplied changes keeps only what it completed, shown as soon as it is there.
        const here = Object.fromEntries(wanted.flatMap((path) => (reply.files[path] === undefined ? [] : [[path, reply.files[path]!]])));
        Object.assign(files, here);
        reports[index] ??= reply.report;
        if (Object.keys(here).length) await arrived(here);
      } catch (error) { fault ??= error; }
    }
  })).finally(() => signal?.removeEventListener('abort', end));
  if (need) return { files: {}, whole: false, need };
  const report = reports.find(Boolean);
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

/** The most times one request's game is looked at, each look followed by at most one repair. */
export const ART_PASSES = 2;
const seenOnScreen = (findings: string[]) => findings.map((finding) => 'How it looks on screen: ' + finding);
/** What the check noticed and a change can remove, asked for as part of the same repair. */
const foundToo = (notes: readonly string[]) => notes.map((note) => 'Found by the check, fix this too: ' + note);

/** A frame that costs more than this plays under 25 frames a second, which is not smooth. */
export const SLOW_MS = 40;
const rate = (ms: number) => Math.max(1, Math.round(1_000 / ms));
const slowAsked = (ms: number) => (ms > SLOW_MS ? [`It runs at about ${rate(ms)} frames a second on this computer (${ms} ms a frame), which is not smooth. Keep every object, effect and detail that is seen, and make each frame cost less: draw repeated things with InstancedMesh or merged geometry, make geometry, textures and materials once and never inside the frame, give shadows and post effects no more passes or size than can be seen, and lower the drawing resolution while frames stay slow.`] : []);
/** The check with the speed that was measured told to the person, and a slow one told as not done. */
const timedCheck = (check: CheckResult, ms: number): CheckResult => (ms ? { ...check, frameMs: ms, checked: [...check.checked, `Timed the running game: about ${rate(ms)} frames a second on this computer`], unchecked: [...(ms > SLOW_MS ? [`It runs at about ${rate(ms)} frames a second on this computer, which is not yet smooth`] : []), ...check.unchecked] } : check);
const NOT_JUDGED = 'The pictures of it running could not be judged, so how it looks was not checked';

/**
 * Runs a session until it is done or needs the reader. Giving it a saved session continues from the step that was
 * saved: finished steps are not paid for again.
 */
const DEAD = /Nothing happens when “|so a screen reader says only|so nobody is told what to enter|cannot be reached with the keyboard|so it cannot be read\. Give it/;
/** The same problem, though it now stands on another line. */
const problemOf = (failure: string) => messageOf(failure).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
const among = (failures: readonly string[]) => { const set = new Set(failures.map(problemOf)); return (failure: string) => set.has(problemOf(failure)); };

/** A check the builder wrote for itself. It can be wrong, so after two repairs it is told to the reader as a note and never holds the build back. */
const OWN_CHECK = /^The check “/;

export async function runBuild(start: BuildSession, deps: BuilderDeps, signal?: AbortSignal): Promise<BuildSession> {
  let out = await buildPass(start, deps, signal);
  // Words that arrived as it finished are built on top of it, not left behind.
  while (out.status === 'done' && !signal?.aborted && deps.added?.waiting()) out = await buildPass(withAdded(out, deps.added.take()), deps, signal);
  return out;
}

async function buildPass(start: BuildSession, deps: BuilderDeps, signal?: AbortSignal): Promise<BuildSession> {
  let session: BuildSession = { ...start, question: undefined };
  if (session.status === 'done') return session;
  if (session.status === 'needs_reader' || session.status === 'cancelled') {
    // The reader chose to go on: failures met before are allowed one more attempt.
    session = { ...session, status: Object.keys(session.files).length ? 'checking' : session.plan.length ? 'writing' : 'planning', seen: [] };
  }
  // Text arrives piece by piece from every writer at once. Drawing the whole build again for each piece stopped the
  // page from answering, so what is streaming is drawn a few times a second; everything else is shown at once.
  let due: ReturnType<typeof setTimeout> | undefined, drawn = 0;
  const show = () => { clearTimeout(due); due = undefined; drawn = Date.now(); deps.onChange?.(session); };
  const showSoon = () => { if (Date.now() - drawn >= LIVE_DRAW_MS) show(); else due ??= setTimeout(show, LIVE_DRAW_MS); };
  const keep = async (change: Partial<BuildSession>) => {
    const was = (name: string) => session.files[name] ?? session.base?.[name];
    const held = (session.locked ?? []).filter((name) => was(name) !== undefined);
    if (change.files) change = { ...change, files: withModels(withHelpers(change.files)) };
    if (change.files && held.length) change = { ...change, files: { ...change.files, ...Object.fromEntries(held.map((name) => [name, was(name)!])) } };
    session = { ...session, ...(change.status || change.files ? { writing: change.status ? undefined : session.writing, reasoning: change.status ? undefined : session.reasoning, live: undefined } : {}), ...(change.status ? { finishedAt: ['done', 'needs_reader', 'cancelled'].includes(change.status) ? Date.now() : undefined } : {}), ...change };
    await deps.save({ ...session, live: undefined });
    show();
  };
  if (deps.watch) deps.watch.file = (path) => { if (!signal?.aborted) void keep({ writing: [...new Set([...(session.writing ?? []), path])] }); };
  // The text of a file as it is written is for the screen only: it is not saved, and the finished file replaces it.
  if (deps.watch) deps.watch.text = (path, add) => {
    if (signal?.aborted) return;
    session = { ...session, live: { ...session.live, [path]: (session.live?.[path] ?? '') + add } };
    showSoon();
  };
  if (deps.watch) deps.watch.plan = (steps) => { if (!signal?.aborted) void keep({ plan: applyModelPlan(session.plan, steps) }); };
  if (deps.watch) deps.watch.reasoning = (note) => { if (!signal?.aborted) void keep({ reasoning: { effort: note.effort ?? session.reasoning?.effort, again: note.again ?? session.reasoning?.again, characters: note.characters ?? session.reasoning?.characters ?? 0 } }); };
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
    const asks = lookups(need, session.looked);
    if (!asks.length && session.notes !== undefined && !session.notes.includes(HAVE_ALL)) { await keep({ notes: session.notes + '\n\n' + HAVE_ALL }); return true; }
    // What one lookup has no room for follows at once, instead of the model being asked to ask again.
    const found: { files: BuildFiles; notes: string } = { files: {}, notes: '' };
    const looked = [...(session.looked ?? [])], left: string[] = [];
    const hunting = asks.some((ask) => ask.open?.length);
    if (hunting) await keep({ plan: noteHunt(session.plan, 'active') });
    let used = 0;
    for (const ask of asks) {
      const names = KINDS.flatMap((kind) => (ask[kind] ?? []).map((item) => [kind, item] as const));
      if (used > LOOKED_CHARS) { left.push(...names.map(([kind, item]) => `${kind}: ${item}`)); continue; }
      const one = await deps.look(ask, session.repo, signal, session.upload?.id);
      if (stopped()) return true;
      // A file this change took away is still on the branch; reading it does not bring it back.
      if (session.removed?.some((name) => one.files[name] !== undefined)) one.files = Object.fromEntries(Object.entries(one.files).filter(([name]) => !session.removed!.includes(name)));
      Object.assign(found.files, one.files);
      used += Object.values(one.files).reduce((sum, body) => sum + body.length, 0);
      if (one.notes?.trim()) found.notes += (found.notes ? '\n\n' : '') + one.notes.trim();
      // One that failed may be asked for again; one that was answered is not run twice.
      for (const [kind, item] of names) {
        const failed = kind === 'read' ? one.files[item] === undefined && !one.notes?.includes(`${item} (lines `) : kind === 'database' ? /database was not read/.test(one.notes ?? '') : new RegExp(`“${item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}”[^\\n]*(?:did not work|was not read)`).test(one.notes ?? '');
        if (!failed) looked.push(nameOf(kind, item));
      }
    }
    if (left.length) found.notes += `${found.notes ? '\n\n' : ''}Not looked up, because there was no more room. Ask again for what you still need:\n${left.slice(0, 100).map((item) => '- ' + item).join('\n')}`;
    const far = session.far?.filter((name) => found.files[name] === undefined);
    const known = (name: string) => !session.far?.includes(name) && (session.files[name] !== undefined || session.base?.[name] !== undefined);
    const fresh = Object.keys(found.files).filter((name) => !known(name));
    const freshNotes = Boolean(found.notes?.trim()) && !(session.notes ?? '').includes(found.notes!.trim());
    // Asked again after being told that it is already shown, or something that failed the same way twice: more tries only spend.
    if (session.notes !== undefined && !fresh.length && !freshNotes) {
      await keep({ status: 'needs_reader', question: 'The builder kept asking for the same thing it had already been shown. Say what is missing, or name the files or details it should use.' });
      return false;
    }
    const names = Object.keys(found.files);
    // What an earlier lookup of this step found stays: dropping it made the model ask for it again.
    const notes = [session.notes, found.notes, names.length ? 'Files now shown: ' + names.join(', ') : ''].filter(Boolean).join('\n\n') || 'Nothing was found.';
    const asked = asks.flatMap((ask) => KINDS.flatMap((kind) => (ask[kind] ?? []).map((item) => `${kind}: ${String(item).slice(0, 200)}`)));
    const saw = [found.notes, names.length ? 'Files now shown: ' + names.join(', ') : ''].filter(Boolean).join('\n\n') || 'Nothing was found.';
    await keep({
      lookups: [...(session.lookups ?? []), { asked, found: saw.slice(0, 4_000), files: names }].slice(-40),
      notes, looked, far,
      ...(hunting ? { plan: noteHunt(session.plan, 'done') } : {}),
      ...(names.length ? {
        base: { ...found.files, ...session.base },
        files: Object.keys(session.files).length ? { ...found.files, ...session.files } : session.files,
        repo: session.repo && { ...session.repo, outline: without(session.repo.outline, found.files) },
        ...(session.upload ? { upload: { ...session.upload, outline: without(session.upload.outline, found.files) } } : {}),
      } : {}),
    });
    return true;
  };

  /** The files the model works on: those changed only by a rule stay out of its sight, and out of what it costs. */
  const near = (files: BuildFiles) => (session.far?.length ? Object.fromEntries(Object.entries(files).filter(([name]) => !session.far!.includes(name))) : files);
  /** Takes a rule to the rest of the repository or attached project. When that cannot be done the change is not whole, and that is said. */
  const spread = async (change: Everywhere | undefined, files: BuildFiles, removed: readonly string[]): Promise<{ files: BuildFiles; problems: string[] }> => {
    if (!change || !(session.repo || session.upload) || !deps.across) return { files, problems: [] };
    // An attached project that was shown whole has no other files; a rule that fits none of them still did nothing.
    if (!session.repo && !session.upload!.outline && !session.far?.length) return { files, problems: change.rewrites.filter((rule) => !rule.found).map((rule) => `The rewrite of “${rule.search.trim().slice(0, 120)}” fits nowhere in the project. Check how the code is really written.`) };
    const shown = [...new Set([...Object.keys(session.base ?? {}), ...Object.keys(files)])].filter((name) => !session.far?.includes(name));
    let done: Across;
    // What an earlier rule changed is sent as it is now: the branch may hold it from before that rule, or from after a save.
    // The files the model saw go along as they were before this step, when an earlier request changed them: that is where the old name is defined now.
    const earlier = shown.filter((name) => session.upload || (session.files[name] !== undefined && session.files[name] !== session.base?.[name]));
    const held = Object.fromEntries([...(session.far ?? []), ...earlier].flatMap((name) => { const now = session.files[name] ?? session.base?.[name]; return now === undefined ? [] : [[name, now]]; }));
    try { done = await deps.across(change, session.repo, shown, held, signal, session.upload?.id); }
    catch (error) {
      signal?.throwIfAborted();
      return { files, problems: [`The same change was not made in the rest of the ${session.repo ? 'repository' : 'project'}: ` + (error instanceof Error ? error.message : 'it could not be read') + '. Ask to search for the old name and change those files.'] };
    }
    // The branch or ZIP still holds what this change took away.
    for (const name of [...(session.removed ?? []), ...removed]) if (files[name] === undefined) { delete done.after[name]; delete done.before[name]; }
    const names = Object.keys(done.after);
    await keep({
      base: { ...done.before, ...session.base },
      far: [...new Set([...(session.far ?? []), ...names])],
      reach: [...new Set([...(session.reach ?? []), ...(names.length ? [`The same change was made in ${names.length} more ${names.length === 1 ? 'file' : 'files'} of the ${session.repo ? 'repository' : 'project'}: ${names.slice(0, 8).join(', ')}${names.length > 8 ? ' and others' : ''}`] : []), ...done.notes])],
    });
    return { files: { ...files, ...done.after }, problems: done.problems };
  };

  /** The files with those taken away left out, and the record of what is gone. A locked file stays. */
  const taken = (files: BuildFiles, removed: readonly string[], written: BuildFiles): { files: BuildFiles; removed: string[] | undefined } => {
    const gone = removed.filter((name) => written[name] === undefined && !session.locked?.includes(name));
    const all = [...new Set([...(session.removed ?? []), ...gone])].filter((name) => written[name] === undefined);
    return { files: gone.length ? Object.fromEntries(Object.entries(files).filter(([name]) => !gone.includes(name))) : files, removed: all.length ? all : undefined };
  };

  /** What looks wrong in a picture of these files; undefined when it could not be judged, which is never a pass. */
  const judge = async (files: BuildFiles, picture: string): Promise<string[] | undefined> => {
    for (let tried = 0; tried < 2 && !stopped(); tried++) {
      try { return (await deps.review!(session.request, files, picture, signal, session.history)).slice(0, 12); } catch { /* one more try */ }
    }
  };

  /** Ends the look-over: with the improved files when `better` says how they ran, else with the best version that worked. */
  const finishArt = async (better?: CheckResult, stillSeen: readonly string[] = []) => {
    const good = session.art!.good!;
    // What a look saw and no kept version answers is told as not done: a build that stops here has not passed.
    const open = (better ? stillSeen : session.art!.asked ?? []).map((finding) => 'Seen when it was looked at, and not yet improved: ' + finding);
    const stood = open.length ? { ...good.check, unresolved: (good.check.unresolved ?? 0) + open.length, unchecked: [...open, ...good.check.unchecked] } : good.check;
    await keep({
      status: 'done', art: { looks: session.art!.looks }, best: undefined, already: undefined, unapplied: undefined,
      ...(better ? { check: { ...better, failures: [], ...(open.length ? { unresolved: (better.unresolved ?? 0) + open.length } : {}), unchecked: [...open, ...better.unchecked] } } : { files: good.files, removed: good.removed, check: stood }),
      plan: mark(noteLook(session.plan, better ? 'Looked at it and improved how it looks' : session.art!.looks > 1 ? 'Looked at it and kept the best version' : 'Looked at it and kept the version that works', 'done'), 'done'),
    });
  };

  /**
   * Whatever was built, once it passes its check, is looked at as it runs. True when there is something to improve; whatever goes
   * wrong with the looking itself, the build is finished as it stands.
   */
  // Each repair and run can take minutes, and a model that keeps finding something new never ends by itself (seen live:
  // 44 minutes). Past the limit the best version is shown with what is left told, and the person says what to do next.
  const late = () => session.repairs > 0 && Date.now() - (session.firstCheckedAt ?? Date.now()) > REPAIR_TIME_MS;
  const lookOver = async (finished: { files: BuildFiles; removed?: string[]; check: CheckResult; left: string[] }): Promise<boolean> => {
    if (late()) return false;
    if (!deps.picture || !deps.review || session.art || session.repo || session.upload
      || !finished.left.every((failure) => DEAD.test(failure) || OWN_CHECK.test(failure))) return false;
    // Counted before anything is spent, so a reload never buys more looks than are allowed.
    await keep({ art: { looks: 1 }, files: finished.files, removed: finished.removed, plan: noteLook(session.plan, 'Looking at it while it runs', 'active') });
    let ms = 0;
    const picture = await deps.picture(finished.files, signal, (cost) => { ms = cost; }).catch(() => undefined);
    const size = picture?.length ?? 0;
    if (picture) void shots.add(session.id, picture, DESKTOP_SHOT);
    const judged = picture && !stopped() ? await judge(finished.files, picture) : undefined;
    const findings = judged ?? [];
    // What still does nothing, what the check noticed and a slow frame are repaired with what was seen, so nothing is only listed.
    const notes = finished.check.improve ?? [];
    const owed = [...finished.left, ...foundToo([...notes, ...slowAsked(ms)])];
    Object.assign(finished.check, timedCheck(finished.check, ms));
    if (picture && !judged) finished.check.unchecked = [NOT_JUDGED, ...finished.check.unchecked];
    if ((!findings.length && !owed.length) || stopped()) {
      await keep({ plan: noteLook(session.plan, judged ? 'Looked at it while it runs' : 'It could not be looked at while running', 'done') });
      return false;
    }
    await keep({
      status: 'repairing', art: { looks: 1, asked: findings, owed: [...finished.left, ...notes].join('\n'), good: { files: session.files, removed: session.removed, failures: finished.left, check: finished.check, size } },
      check: { ...finished.check, failures: [...owed, ...seenOnScreen(findings)] },
      plan: noteLook(session.plan, 'Improving how it looks', 'active'),
    });
    return true;
  };

  try {
    while (true) {
      if (stopped() && session.art?.good) { await finishArt(); return session; }
      if (stopped()) { await keep({ status: 'cancelled' }); return session; }
      const words = deps.added?.take() ?? [];
      if (words.length) await keep(withAdded(session, words));
      if (session.status === 'planning') {
        // Something new is planned first: the plan picks the skills in any language, says how hard to think, and splits
        // large work into shares that are written at the same time. A change to what exists starts writing at once, and the
        // writer may answer that it needs a plan first (below), so a large one is designed and a small one never waits.
        const changing = Boolean(session.base && Object.keys(session.base).length);
        // A planning call that fails never holds the build back: the work is then written without one.
        const planned = changing || session.repo || session.upload ? undefined : await deps.plan(session.request, 'high', signal, session.history).catch(() => undefined);
        if (stopped()) continue;
        const { plan: steps, skills, question, parts, agreement, depth } = Array.isArray(planned) ? { plan: planned, skills: undefined, question: undefined, parts: undefined, agreement: undefined, depth: undefined } : planned ?? { plan: [] as string[], skills: undefined, question: undefined, parts: undefined, agreement: undefined, depth: undefined };
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        const titles = steps.map((title) => title.trim()).filter(Boolean);
        const plan: PlanStep[] = (titles.length ? titles : [requestTitle(session.request, changing)]).map((title, index) => ({ id: 'step-' + index, title, status: index ? 'pending' : 'active' }));
        await keep({ status: 'writing', skills: skills ? [...new Set([...skills, ...(session.skills ?? [])])] : session.skills, depth, ...(parts ? { parts, agreement } : {}), plan: [...plan, { id: CHECK_STEP, title: 'Run it and check the result', status: 'pending' }] });
      } else if (session.status === 'writing' && session.parts) {
        const { files, report, whole, need } = await writeShares(session, deps, signal, (share) => keep({ files: { ...session.files, ...share } }));
        if (stopped()) continue;
        // They wrote without the data that was asked for, so what they wrote is not kept.
        if (need) { await keep({ files: Object.fromEntries(Object.entries(session.files).filter(([path]) => !session.parts!.flat().includes(path))) }); if (await lookUp(need)) continue; return session; }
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
        const whole = session.written?.length ? session.files : session.base;
        const base = whole && near(whole);
        const others = session.base && !session.repo && !session.routed && !session.written?.length ? deps.projects?.() : undefined;
        const { files: wrote, removed, unapplied: left, partial, need, question, report, buildPlan, turn, planFirst, everywhere } = read(await deps.write(session.request, session.plan.filter(isModelStep).map((step) => step.title), 'none', signal, base, { ...more(session), ...(fresh ? { shell: true } : {}), ...(others ? { projects: others } : {}), ...(!fresh && !session.designed && !session.written?.length ? { mayPlan: true } : {}) }));
        // Nothing was written: the same request goes on with the right files, and the project first shown is untouched.
        if (turn) { await keep(await deps.turnTo?.(turn) ?? { routed: true }); continue; }
        // A large change is designed first, with everything read so far, and then written at that depth. A plan that fails holds nothing back.
        if (planFirst) {
          const made = await deps.plan(session.request, 'high', signal, session.history, { files: base, outline: session.repo?.outline ?? session.upload?.outline, notes: session.notes, ...(session.repo ? { repository: true } : {}) }).catch(() => undefined);
          if (stopped()) continue;
          const design = Array.isArray(made) ? { plan: made } as Exclude<Planned, string[]> : made;
          if (design?.question) { await keep({ status: 'needs_reader', question: design.question }); return session; }
          const steps = (design?.plan ?? []).map((title) => title.trim()).filter(Boolean);
          await keep({ designed: true, depth: design?.depth ?? 'high', skills: design?.skills ? [...new Set([...design.skills, ...(session.skills ?? [])])] : session.skills, ...(steps.length ? { plan: applyModelPlan(session.plan, steps) } : {}) });
          continue;
        }
        // The plan normally arrives while the files are written; a reply that carried it only at the end sets it here.
        if (buildPlan?.length) await keep({ plan: applyModelPlan(session.plan, buildPlan) });
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        const { files: written, problems } = await spread(everywhere, wrote, removed);
        const unapplied = [...left, ...problems];
        // A change returns only what it touched; everything else stays as it was.
        const { files, removed: gone } = taken(Object.keys(written).length || unapplied.length || removed.length ? { ...(session.written?.length ? session.files : session.base), ...written } : session.written?.length ? session.files : written, removed, written);
        // The first reply says what is being made; a continuation of it does not replace that.
        // A later pass of a new build describes all of it and replaces the half-way words; of a change, the first words stay.
        if (report && !(session.written?.length && session.report && Object.keys(session.base ?? {}).length)) await keep({ report });
        // A large new build is cut off by its length with the page written and its files not: those files are written at the
        // same time from that page, as for any new page, instead of one after another.
        if (partial && fresh && !unapplied.length && /<\/html>/i.test(files['index.html'] ?? '') && linkedFiles(files['index.html'] ?? '').some((name) => withHelpers(files)[name] === undefined)) {
          await keep({ files, shelled: true });
          continue;
        }
        // A cut-off reply is continued for as long as it keeps adding files.
        if (partial && Object.keys(written).some((path) => !session.written?.includes(path))) {
          await keep({ files, removed: gone, written: [...new Set([...(session.written ?? []), ...Object.keys(written)])], notes: undefined, looked: undefined });
          continue;
        }
        if (!Object.keys(files).length) { await keep({ status: 'needs_reader', question: gone?.length ? 'That would delete every file there is, so nothing was changed. Say which files should stay.' : 'No files were written. Try again, or describe the request differently.' }); return session; }
        // The page links files that are not written yet: they are written now, at the same time.
        if (fresh && !unapplied.length && !removed.length && (linkedFiles(files['index.html'] ?? '').some((name) => withHelpers(files)[name] === undefined) || importedFiles(files).length)) {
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
        await keep({ status: 'checking', files, removed: gone, plan, unapplied: missed, notes: undefined, looked: undefined, written: undefined });
      } else if (session.status === 'checking') {
        if (!session.firstCheckedAt) await keep({ firstCheckedAt: Date.now() });
        const media = await deps.assets?.(session.files, signal, (name) => { if (!stopped()) void keep({ writing: [name] }); });
        if (stopped()) continue;
        if (media && (media.files !== session.files || session.writing)) await keep({ files: media.files, writing: undefined });
        if (media?.failures.some((failure) => /\.(png|jpe?g|webp)” of .*download was declined/i.test(failure))) await keep({ noPhotos: true });
        const { picture, ...ran } = await deps.check(session.files, signal);
        if (picture) void shots.add(session.id, picture, PHONE_SHOT);
        if (stopped()) continue;
        if (media?.failures.length) ran.failures = [...media.failures, ...ran.failures];
        // A change that is not in the files is a failure even when what is there runs.
        const check = session.unapplied?.length ? { ...ran, failures: [...session.unapplied, ...ran.failures] } : ran;
        if (session.reach?.length) check.unchecked = [...session.reach, ...check.unchecked];
        // The improved game has to run as well as the one it replaces, and must still show something.
        const good = session.art?.good;
        if (good) {
          const works = check.failures.every(among(good.failures));
          let ms = 0;
          const now = works ? await deps.picture?.(session.files, signal, (cost) => { ms = cost; }).catch(() => undefined) : undefined;
          if (stopped()) continue;
          // A blank or black frame packs far smaller than a scene. Where no picture could be taken before either, the run decides.
          if (!works || (good.size > 0 && (!now || now.length <= good.size * 0.35))) { await finishArt(); return session; }
          if (now) void shots.add(session.id, now, DESKTOP_SHOT);
          // What this run still found is told from this run, so what was fixed is no longer listed.
          const kept: CheckResult = timedCheck({ ...check, failures: [], ...(check.failures.length ? { unresolved: check.failures.length } : {}), unchecked: [...check.failures.map(messageOf), ...check.unchecked] }, ms);
          const looks = session.art!.looks;
          if (looks < ART_PASSES && !late()) {
            // This is now the version to fall back to.
            await keep({ art: { looks: looks + 1, owed: session.art!.owed, good: { files: session.files, removed: session.removed, failures: check.failures, check: kept, size: now?.length ?? 0 } }, plan: noteLook(session.plan, 'Looking at it again', 'active') });
            const judged = now ? await judge(session.files, now) : undefined;
            const findings = judged ?? [];
            if (now && !judged) kept.unchecked = [NOT_JUDGED, ...kept.unchecked];
            if (stopped()) continue;
            // The same list again means the last repair could not remove it: asking a third time only spends.
            const owed = [...check.failures, ...(check.improve ?? []), ...(ms > SLOW_MS ? ['slow frames'] : [])].join('\n');
            const again = owed && owed !== session.art!.owed ? [...check.failures, ...foundToo([...(check.improve ?? []), ...slowAsked(ms)])] : [];
            if (findings.length || again.length) {
              await keep({ status: 'repairing', art: { ...session.art!, asked: findings, owed }, check: { ...kept, failures: [...again, ...seenOnScreen(findings)] }, plan: noteLook(session.plan, 'Improving how it looks', 'active') });
              continue;
            }
            await finishArt(kept);
            return session;
          }
          // The last round of changes is looked at too. What it sees is repaired once more rather than left as a list
          // (owner 2027-01-02: a finished build leaves nothing "still to improve"). That closing repair is run, not
          // looked at again: a look always finds one more thing. Past the time limit what was seen is told.
          const last = now && looks <= ART_PASSES ? await judge(session.files, now) : undefined;
          const stillSeen = last ?? [];
          if (now && looks <= ART_PASSES && !last) kept.unchecked = [NOT_JUDGED, ...kept.unchecked];
          if (stopped()) continue;
          if (stillSeen.length && looks === ART_PASSES && !late()) {
            await keep({ status: 'repairing', art: { looks: looks + 1, asked: stillSeen, owed: session.art!.owed, good: { files: session.files, removed: session.removed, failures: check.failures, check: kept, size: now!.length } }, check: { ...kept, failures: seenOnScreen(stillSeen) }, plan: noteLook(session.plan, 'Improving how it looks', 'active') });
            continue;
          }
          await finishArt(kept, stillSeen);
          return session;
        }
        // A control that still does nothing after one repair is told to the reader; it never holds the build back.
        // A project that came with faults of its own: a repair has tried them, and what it could not remove is told, not
        // held against the change that was asked for. The project as it was is run once to know which those are.
        let already = session.already;
        if (!already && session.repairs > 0 && check.failures.length && !session.unapplied?.length && (session.repo || session.upload) && session.base) {
          already = await deps.check(session.base, signal).then((was) => was.failures, () => []);
          if (stopped()) continue;
        }
        const old = among(already ?? []);
        // Every problem of the best state is still here and others came with the repair: it did harm, so it is taken back.
        // Files that were looked up since stay in view.
        const best = session.best && { ...session.best, files: { ...Object.fromEntries(Object.entries(session.base ?? {}).filter(([name]) => !session.best!.removed?.includes(name))), ...session.best.files } };
        const worse = best && session.repairs > 0 && check.failures.length > best.failures.length && best.failures.every(among(check.failures));
        // The build is shown in its best state, with what is left told as a note instead of as a task for the reader.
        // True when the finished game is to be improved first, so the loop goes on.
        const settle = async (): Promise<boolean> => {
          const left = worse ? best.failures : check.failures;
          const shown = { ...check, failures: [], unresolved: left.length, unchecked: [...left.map((failure) => (old(failure) ? 'This was already so before the change: ' : '') + messageOf(failure)), ...check.unchecked] };
          if (await lookOver({ files: worse ? best.files : session.files, removed: worse ? best.removed : session.removed, check: shown, left })) return true;
          await keep({ status: 'done', ...(worse ? { files: best.files, removed: best.removed } : {}), best: undefined, already: undefined,
            check: shown, plan: mark(session.plan, 'done') });
          return false;
        };
        // A control that still does nothing after one repair is told to the reader; it never holds the build back.
        if (!check.failures.length || (session.repairs > 0 && check.failures.every((failure) => DEAD.test(failure) || old(failure))) || (session.repairs >= 2 && check.failures.every((failure) => OWN_CHECK.test(failure) || DEAD.test(failure) || old(failure)))) {
          if (await settle()) continue;
          return session;
        }
        if (late()) {
          if (await settle()) continue;
          return session;
        }
        const met = fingerprint(check.failures.map(messageOf).sort()) + '|' + fingerprint(sorted(session.files));
        // The reader is never asked to repair anything. A repair that changed nothing is tried again with a different method
        // (see approach). Only after every method has been tried twice over is the problem reported as an open note, not as a task.
        // A problem that three repairs in a row left in place, whatever they changed, is not going to be removed by a fourth: the page
        // already opens and runs, so it is shown with the problem noted instead of the reader waiting on it for an hour.
        const same = fingerprint(check.failures.map(messageOf).sort()) + '|';
        if (session.repairs >= 3 && session.seen.slice(-3).every((earlier) => earlier.startsWith(same))) {
          if (await settle()) continue;
          return session;
        }
        // Repairs that swap between two problems (fixing A brings back B, fixing B brings back A) are going round, as the OpenHands
        // stuck detector finds by an alternating pattern: after three such swings the build is shown with both problems noted.
        const problems = [...session.seen, met].map((earlier) => earlier.slice(0, earlier.indexOf('|') + 1)).slice(-6);
        if (problems.length === 6 && problems[0] !== problems[1] && problems.every((one, index) => one === problems[index % 2])) {
          if (await settle()) continue;
          return session;
        }
        if (session.seen.filter((earlier) => earlier === met).length >= 2 * METHODS.length) {
          if (await settle()) continue;
          return session;
        }
        if (worse) {
          const added = check.failures.filter((failure) => !among(best.failures)(failure));
          await keep({ status: 'repairing', files: best.files, removed: best.removed, already, seen: [...session.seen, met], plan: noteRepair(session.plan, best.failures, session.repairs + 1),
            check: { ...check, failures: [...best.failures, TAKEN_BACK + added.slice(0, 6).map(messageOf).join(' | ')] } });
          continue;
        }
        await keep({ status: 'repairing', check, already, seen: [...session.seen, met], plan: noteRepair(session.plan, check.failures, session.repairs + 1), best: { files: session.files, removed: session.removed, failures: check.failures } });
      } else if (session.art?.good) {
        // One ordinary repair for what was seen in this look. It is not asked twice: a look-up or a question ends it.
        if (late()) { await finishArt(); return session; }
        const skills = [...new Set([...(session.skills ?? []), 'game-kits'])];
        const { files: fixed, removed, unapplied, need, question } = read(await deps.repair(session.request, session.files, session.check?.failures ?? [], 'none', signal, { ...more(session), skills }));
        if (stopped()) continue;
        if (need || question || (!Object.keys(fixed).length && !removed.length)) { await finishArt(); return session; }
        await keep({ status: 'checking', ...taken({ ...session.files, ...fixed }, removed, fixed), unapplied, notes: undefined, looked: undefined });
      } else {
        const failures = session.check?.failures ?? [];
        // The same problem met on different files: the earlier fix did not work.
        const own = failures.filter((failure) => !failure.startsWith(TAKEN_BACK));
        // The same problem met on different files: the earlier fix did not work. One taken back is such a fix too.
        const before = Math.max(own.length < failures.length ? 1 : 0, session.seen.slice(0, -1).filter((met) => met.startsWith(fingerprint(own.map(messageOf).sort()) + '|')).length);
        const { files: fixed, removed, unapplied: missed, need, question, everywhere } = read(await deps.repair(session.request, near(session.files), [...approach(before), ...failures], before > 0 ? 'max' : 'high', signal, more(session)));
        if (question) { await keep({ status: 'needs_reader', question }); return session; }
        if (need) { if (await lookUp(need)) continue; return session; }
        const { files: changed, problems } = await spread(everywhere, fixed, removed);
        const unapplied = [...missed, ...problems];
        // The same check runs again on whatever came back; unchanged files are caught there.
        await keep({ status: 'checking', ...taken({ ...session.files, ...changed }, removed, changed), repairs: session.repairs + 1, unapplied, notes: undefined, looked: undefined });
      }
    }
  } catch (error) {
    // The build already worked before the look-over, so nothing that goes wrong in it fails the build.
    if (session.art?.good) { await finishArt(); return session; }
    if (stopped()) { await keep({ status: 'cancelled' }); return session; }
    // A broken line is no ending and nothing for the person to answer: the build keeps its place, and the page goes on with it later.
    if (lineBroke(error)) throw error;
    // A refused or failed step keeps everything made so far; the reader decides whether to go on.
    const reason = error instanceof Error ? error.message : 'A step failed.';
    const resumeAt = session.status;
    await keep({ status: 'needs_reader', question: reason });
    // The server's own message may already say the work is saved; it is not said twice.
    return { ...session, status: 'needs_reader', question: reason + (resumeAt === 'planning' || /\byour work is saved\b/i.test(reason) ? '' : ' The work so far is saved.') };
  }
}
