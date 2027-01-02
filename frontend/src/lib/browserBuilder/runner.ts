/**
 * Runs builds for the chat. A build belongs to this tab, not to one chat view, so reading another chat does not stop
 * it. The chat message only names the build; the work is read from here.
 */
import { stopOnServerWhenAborted } from './stopOnServer';
import { announce } from '../work/leases';
import { stayAwake } from '../computer/awake';
import { lineBroke } from '../chatRunControl';
import { pullMerge, switchMerge } from './gitSync';
import { turnTiming } from '../turnTiming';
import { checkDatabase, checkInBrowser, checkSyntax, lookAtGame, NOT_RUN } from './browserCheck';
import { dataWarnings, missingImports, staticProblems } from './guards';
import { lookUpPackages, type AskPackages } from './packages';
import { MODEL_FILE } from '../model3d/kinds';
import { messageOf } from './places';
import { projectKind } from './programs';
import { removedNames, type RemovedName } from './removedNames';
import { folderPlans, runPlan, runWords } from './runPlan';
import { storedStepIds, type StepIds } from './modelSteps';
import { newBuildSession } from './newSession';
import type { Across, BuildSession, BuilderDeps, CheckResult, Given, Need } from './loop';
import { createBuildRecorder, timedSteps } from './buildRecorder';
import { loadSessions, saveSession } from './sessionStore';
import { browserDisk, createBuilderStore, otherTabs } from './builderStore';
import { lookInProject, lookupNotes, openedProject, wholeProject, type UploadedProject } from '../uploadedProject';
import { mediaSkills } from './assets';
import { changeOf, chatProjects, describeProject, likelyProject, lockRule } from './projects';

/** The loop carries the text of every library a build may use, about 290 KB: it is fetched when a build starts, not with every chat. */
const buildLoop = () => import('./loop');


/** The newest build named in a chat, if there is one. */
export function lastBuildId(messages: ReadonlyArray<{ role: string; content: string }>): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const found = messages[i]!.role === 'assistant' && /^```xroga-build\n([0-9a-f-]{36})\n```/i.exec(messages[i]!.content);
    if (found) return found[1];
  }
}

/** Every build named in a chat, oldest first. */
export function buildIdsIn(messages: ReadonlyArray<{ role: string; content: string }>): string[] {
  const ids: string[] = [];
  for (const message of messages) {
    const found = message.role === 'assistant' ? /^```xroga-build\n([0-9a-f-]{36})\n```/i.exec(message.content) : null;
    if (found && !ids.includes(found[1]!)) ids.push(found[1]!);
  }
  return ids;
}

export interface BuildView { session?: BuildSession; running: boolean; problem?: string }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Repo = NonNullable<BuildSession['repo']>;
type Deps = Pick<BuilderDeps, 'plan' | 'write' | 'repair' | 'check' | 'look' | 'across' | 'watch' | 'assets' | 'picture' | 'review'> & { syntax?: BuilderDeps['check']; database?: typeof checkDatabase; /** Tells the server how the build is going; never waited on. */ report?: (session: BuildSession, final?: boolean) => void; packages?: AskPackages; uses?: (removed: RemovedName[], repo: BuildSession['repo'], now: Record<string, string>, signal?: AbortSignal, upload?: string) => Promise<StillUsed[]> };
/** Files that still use a name a change took away. */
export interface StillUsed { path: string; name: string; files: string[] }

/** Reads files by name, asking again for those one answer had no room for. A name that never comes is not in the repository or cannot be shown. */
export async function readNamed(names: string[], look: (names: string[]) => Promise<{ files: Record<string, string> }>): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (let left = names; left.length;) {
    const asked = left.slice(0, 100), got = (await look(asked)).files;
    const came = asked.filter((name) => got[name] !== undefined);
    for (const name of came) files[name] = got[name]!;
    // An answer that brought something may have been full, so the rest is asked for again; one that brought nothing is final.
    const rest = came.length ? asked.filter((name) => got[name] === undefined) : [];
    left = [...rest, ...left.slice(100)];
  }
  return files;
}

/** The skills a request names and those the media it wants in the app needs, each once. */
const workSkills = (named: readonly string[] | undefined, media: Pick<BuildSession, 'skills'>): Pick<BuildSession, 'skills'> => { const skills = [...new Set([...(named ?? []), ...(media.skills ?? [])])]; return skills.length ? { skills } : {}; };
/** The guidance on media, for a request that wants some in the app. */
const forMedia = (request: string, base?: Record<string, string>, given?: Given): Pick<BuildSession, 'skills'> => { const skills = mediaSkills(request, base, given?.material ?? ''); return skills.length ? { skills } : {}; };

export function createRunner(storage: () => Store, deps: (repository: boolean, given?: Given, ids?: StepIds) => Promise<Deps>, readRepository?: (repo: Repo, also?: string[]) => Promise<{ files: Record<string, string>; outline?: string }>, ready?: () => Promise<void>) {
  const views = new Map<string, BuildView>();
  const stops = new Map<string, AbortController>();
  /** Builds the person pressed Stop on, told apart from ones ended for another reason. */
  const byPerson = new Set<string>();
  const listeners = new Set<() => void>();
  let owner = '';
  let picked: string | undefined;
  let note: string | undefined;
  const given = new Map<string, Given>();
  /** For a request that may be about another project of its chat: those projects, and how to go over to one. */
  const routes = new Map<string, Pick<BuilderDeps, 'projects' | 'turnTo'>>();
  const put = (id: string, view: BuildView) => { views.set(owner + '/' + id, view); listeners.forEach((tell) => tell()); };
  const view = (id: string): BuildView => {
    const known = views.get(owner + '/' + id);
    if (known) return known;
    const saved: BuildView = { session: owner ? loadSessions(storage(), owner).find((item) => item.id === id) : undefined, running: false };
    views.set(owner + '/' + id, saved);
    return saved;
  };
  // Marked while a build runs in some tab; a mark left behind means the page died under it.
  const liveKey = (who: string, id: string) => `xroga_build_live:${who}:${id}`;
  const mark = (key: string, value: string) => { try { storage().setItem(key, value); } catch { /* full or closed storage only loses the carry-on */ } };
  /** Held for as long as a build runs, so a second tab never runs the same one. */
  const held = async (id: string) => {
    const locks = globalThis.navigator?.locks;
    if (!locks) return () => {};
    return new Promise<(() => void) | undefined>((ready) => {
      void locks.request(`xroga-build-${id}`, { ifAvailable: true }, (lock) => (lock ? new Promise<void>((done) => ready(done)) : ready(undefined)));
    });
  };
  const isOver = (session?: BuildSession) => !session || session.status === 'done' || session.status === 'needs_reader' || session.status === 'cancelled';
  /** Still being worked on, here or in another tab. */
  const busy = (id: string) => stops.has(id) || (!isOver(view(id).session) && Boolean(storage().getItem(liveKey(owner, id))));
  /** The newest build of a product that is still at work. */
  const atWork = (ids: readonly string[], project: string) => [...ids].reverse().find((id) => { const { session } = view(id); return session && (session.project ?? id) === project && busy(id); });
  /** Waits until a build has ended, and gives what it left. One that was cut off is carried on first. */
  const ended = async (id: string, signal?: AbortSignal): Promise<BuildSession | undefined> => {
    const mine = owner;
    if (!stops.has(id) && busy(id)) void run(view(id).session!);
    await new Promise<void>((done) => {
      const look = () => { if (stops.has(id) && !signal?.aborted && owner === mine) return; listeners.delete(look); signal?.removeEventListener('abort', look); done(); };
      listeners.add(look);
      signal?.addEventListener('abort', look);
      look();
    });
    if (signal?.aborted || owner !== mine) return undefined;
    // Another tab may be the one running it; its lock is free when it has ended, and its result is in the storage both share.
    const locks = globalThis.navigator?.locks;
    if (locks) await locks.request(`xroga-build-${id}`, { signal }, () => undefined).catch(() => undefined);
    const left = loadSessions(storage(), mine).find((item) => item.id === id) ?? view(id).session;
    // One that ended before it wrote anything leaves the product as it was.
    return left && !Object.keys(left.files).length && left.base ? { ...left, files: left.base } : left;
  };
  const changed = (from: BuildSession, project: string, request: string) => Object.fromEntries(Object.entries(changeOf(from, project, request)).filter(([, value]) => value !== undefined));
  /** Builds waiting for a lost connection: how often each was tried without getting any further. */
  const retries = new Map<string, { tries: number; timer: ReturnType<typeof setTimeout> }>();
  const MAX_RETRIES = 8;
  const reached = ({ status, plan, files }: BuildSession) => JSON.stringify([status, plan.length, Object.entries(files).map(([name, body]) => [name, body.length])]);
  const noRetry = (id: string) => { clearTimeout(retries.get(id)?.timer); retries.delete(id); };
  /** Not every lost connection is announced by the browser, so it is also tried again by itself: soon at first, then up to five minutes apart. */
  const tryAgain = (id: string, further: boolean) => {
    const tries = further ? 0 : retries.get(id)?.tries ?? 0;
    noRetry(id);
    // Trying for ever keeps the button turning and may keep spending. After this many with no progress the person decides.
    if (tries >= MAX_RETRIES) {
      const { session } = view(id);
      put(id, { session, running: false, problem: 'The connection kept being lost, so it stopped trying. Say "continue" to go on.' });
      return;
    }
    const timer = setTimeout(() => { const { session, running } = view(id); if (session && !running && !isOver(session)) void run(session); }, Math.min(5_000 * 2 ** tries, 300_000));
    (timer as { unref?: () => void }).unref?.();
    retries.set(id, { tries: tries + 1, timer });
  };
  /** What the person sent to a build while it ran, until the build reads it. */
  const added = new Map<string, string[]>(), heard = new Map<string, Set<string>>();
  const run = async (start: BuildSession) => {
    const mine = owner;
    clearTimeout(retries.get(start.id)?.timer);
    const begun = start;
    const controller = new AbortController();
    stops.set(start.id, controller);
    put(start.id, { session: start, running: true });
    const show = (session: BuildSession, running: boolean, problem?: string) => { if (owner === mine) put(session.id, { session, running, problem }); };
    let latest = start;
    // Other devices of the same person can see that this is running.
    const over = announce(start.id, start.request);
    const release = await held(start.id);
    if (!release) { over(); stops.delete(start.id); show(start, false, 'This build is already running in another tab.'); return; }
    mark(liveKey(mine, start.id), '1');
    // The person goes to another tab, window or Chrome profile meanwhile: the build keeps its speed there.
    const awake = stayAwake();
    const loop = buildLoop();
    loop.catch(() => undefined);
    let cut = false;
    const time = turnTiming('build-' + start.id);
    const timed = (next: BuildSession) => {
      if (next.status !== 'planning') time('planned');
      if (next.writing?.length || Object.keys(next.files).some((name) => next.files[name] !== next.base?.[name])) time('first_file');
      if (next.status === 'checking') time('written');
      if (next.check) time('checked');
    };
    try {
      if (start.after) {
        saveSession(storage(), mine, start);
        const from = await ended(start.after, controller.signal);
        if (from) {
          const { after: _, ...rest } = start;
          const change: Partial<BuildSession> = changed(from, start.project ?? start.id, start.request);
          const next: BuildSession = { ...rest, ...forMedia(start.request, change.base, given.get(start.id)), ...change };
          latest = start = next.repo && next.base ? { ...next, repo: { ...next.repo, outline: from.repo?.outline } } : next;
          show(start, true);
        }
      }
      if (start.repo && !start.base && !controller.signal.aborted) {
        if (!readRepository) throw new Error('The repository could not be read.');
        const read = await readRepository(start.repo);
        latest = start = { ...start, base: read.files, repo: { ...start.repo, outline: read.outline } };
        show(start, true);
      }
      saveSession(storage(), mine, start);
      const steps = await deps(Boolean(start.repo || start.upload), given.get(start.id), storedStepIds(storage, `xroga_build_steps:${mine}:${start.id}`));
      const { runBuild } = await loop.catch(buildLoop);
      const finished = await runBuild(start, {
        ...steps,
        ...routes.get(start.id),
        added: { take: () => added.get(start.id)?.splice(0) ?? [], waiting: () => Boolean(added.get(start.id)?.length) },
        // A repository that is not a plain web page is not claimed to have been run.
        check: async (files, signal) => {
          // Only what this build touched is read, so mistakes that were already there are not its failures.
          const changed = () => Object.fromEntries(Object.entries(files).filter(([name, body]) => latest.base?.[name] !== body));
          const packages = lookUpPackages(files, latest.base, steps.packages, signal);
          // The page and the database are tried at the same time; neither needs the other's result.
          const gone = start.repo || start.upload ? removedNames(files, latest.base, latest.removed) : [];
          const used = gone.length ? steps.uses?.(gone, start.repo, start.upload ? files : changed(), signal, start.upload?.id).then((found) => ({ found, missed: '' }), (error: unknown) => ({ found: [], missed: error instanceof Error ? error.message : 'it could not be read' })) : undefined;
          const [ran, branch, uses] = await Promise.all([!((start.repo || start.upload) && projectKind(files) === 'other') ? steps.check(files, signal)
            : steps.syntax ? steps.syntax(changed(), signal) : { failures: [], checked: [], unchecked: [NOT_RUN] } as CheckResult, steps.database?.(files, latest.base, signal), used]);
          if (uses?.missed) ran.unchecked = [...ran.unchecked, `Whether other files still use ${gone.slice(0, 5).map((item) => (item.name === '*' ? item.path : item.name)).join(', ')}, which this change took away: ${uses.missed}`];
          if (uses?.found.length) ran.failures = [...uses.found.map(({ path, name, files: users }) => `${name === '*' ? `${path} was deleted` : `“${name}” was taken out of ${path}`}, but ${users.slice(0, 12).join(', ')}${users.length > 12 ? ` and ${users.length - 12} more` : ''} still ${users.length === 1 ? 'uses' : 'use'} it. ${name === '*' ? 'Change those files too, or put it back.' : 'Keep the name working there, or change those files too.'}`), ...ran.failures];
          // What cannot run in a browser is said together with how to run it on a computer.
          const plan = projectKind(files) === 'other' ? runPlan(files) : undefined;
          if (plan) ran.unchecked = [...ran.unchecked, runWords(plan)];
          else if (projectKind(files) === 'other') ran.unchecked = [...ran.unchecked, ...folderPlans(files).map((part) => runWords(part.plan, part.folder))];
          if (branch) { ran.failures = [...ran.failures, ...branch.failures]; ran.checked = [...ran.checked, ...branch.checked]; ran.unchecked = [...ran.unchecked, ...branch.unchecked]; }
          const brought = await packages();
          ran.failures = [...ran.failures, ...brought.failures]; ran.checked = [...ran.checked, ...brought.checked]; ran.unchecked = [...brought.unchecked, ...ran.unchecked];
          const models = Object.fromEntries(Object.entries(changed()).filter(([name]) => MODEL_FILE.test(name)));
          if (Object.keys(models).length) {
            const read = await (await import('../model3d/attached')).writtenModels(models);
            ran.failures = [...ran.failures, ...read.failures]; ran.checked = [...ran.checked, ...read.checked]; ran.unchecked = [...read.unchecked, ...ran.unchecked];
          }
          const warnings = dataWarnings(files, latest.base);
          if (warnings.length) ran.unchecked = [...warnings, ...ran.unchecked];
          // A wait put there on purpose is a change to the files; the other warnings ask for a service or a backup.
          const waits = warnings.filter((warning) => / on purpose, although nothing is loading/.test(warning));
          if (waits.length) ran.improve = [...(ran.improve ?? []), ...waits];
          // Only a run shows an import of a file that is not there; what cannot run is read for it.
          const found = [...(projectKind(files) === 'other' ? missingImports(files, latest.base, latest.repo?.outline) : []), ...staticProblems(files, latest.base)];
          return found.length ? { ...ran, failures: [...found, ...ran.failures] } : ran;
        },
        save: async (next) => saveSession(storage(), mine, next),
        onChange: (next) => { latest = next; show(next, true); timed(next); steps.report?.(next); },
      }, controller.signal);
      show(finished, false);
      steps.report?.(finished, true);
    } catch (error) {
      // A lost connection is not an ending: the build carries on once it is back.
      cut = !controller.signal.aborted && lineBroke(error);
      // The person’s own Stop is an ending, not a fault: it is kept as stopped, so the answer says so and can be taken up again.
      if (byPerson.has(start.id) && controller.signal.aborted) {
        latest = { ...latest, status: 'cancelled' };
        saveSession(storage(), mine, latest);
        show(latest, false);
      } else show(latest, false, cut ? 'The connection was lost. The build goes on by itself as soon as it is back.' : error instanceof Error ? error.message : 'The build stopped.');
    } finally {
      time('finished');
      void awake.then((rest) => rest());
      if (!cut) mark(liveKey(mine, start.id), '');
      release();
      over();
      byPerson.delete(start.id);
      stops.delete(start.id);
      if (!cut) { added.delete(start.id); heard.delete(start.id); }
      if (cut && owner === mine) tryAgain(start.id, reached(latest) !== reached(begun)); else noRetry(start.id);
      listeners.forEach((tell) => tell());
    }
  };
  /** Stop also ends the wait for a lost connection. */
  const stopOne = (id: string) => {
    if (stops.has(id)) byPerson.add(id);
    stops.get(id)?.abort();
    if (!retries.has(id) || stops.has(id)) return;
    noRetry(id);
    mark(liveKey(owner, id), '');
    const { session } = view(id);
    const stopped = session && { ...session, status: 'cancelled' as const, finishedAt: Date.now() };
    if (stopped) saveSession(storage(), owner, stopped);
    put(id, { session: stopped, running: false });
  };
  /** Builds cut off by a reload, a restart or a lost connection start again from what was saved. */
  const carryOn = () => {
    if (!owner) return;
    for (const session of loadSessions(storage(), owner)) {
      if (!isOver(session) && !stops.has(session.id) && storage().getItem(liveKey(owner, session.id))) void run(session);
    }
  };
  globalThis.window?.addEventListener?.('online', carryOn);
  return {
    view,
    carryOn,
    /** Another tab saved builds: those shown here and not being made here take over what it saved. */
    refresh: () => {
      if (!owner || !views.size) return;
      const all = new Map(loadSessions(storage(), owner).map((item) => [item.id, item]));
      let new_ = false;
      for (const [key, shown] of views) {
        const id = key.slice(owner.length + 1), now = all.get(id);
        if (!now || stops.has(id) || JSON.stringify(shown.session) === JSON.stringify(now)) continue;
        views.set(key, { session: now, running: false });
        new_ = true;
      }
      if (new_) listeners.forEach((tell) => tell());
    },
    subscribe: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
    /** A different account starts from its own saved builds; the last account's work is stopped. */
    setOwner: (next: string) => {
      if (next === owner) return;
      picked = note = undefined;
      stops.forEach((controller) => controller.abort());
      [...retries.keys()].forEach(noRetry);
      owner = next;
      views.clear();
      listeners.forEach((tell) => tell());
      // Saved builds are loaded from the browser's own storage first, then any cut off by a reload go on.
      if (ready) void ready().then(() => { if (owner !== next) return; views.clear(); listeners.forEach((tell) => tell()); carryOn(); });
      else carryOn();
    },
    /** `earlier` names the build this request changes, or every build of the chat, oldest first, to choose from. */
    start: (id: string, request: string, earlier?: string | readonly string[], repo?: Repo, with_?: Given, upload?: UploadedProject, skills?: string[]) => {
      // An attached project is what the request is about; with a repository chosen it is only material for that.
      if (upload && !repo) {
        const about = [note, with_?.material].filter(Boolean).join('\n\n') || undefined;
        picked = note = undefined;
        given.set(id, { ...with_, material: about });
        return run({ ...newBuildSession(id, request, upload.files), ...workSkills(skills, forMedia(request, upload.files, with_)), project: id, upload: { id: upload.id, name: upload.name, outline: upload.outline || undefined } });
      }
      const ids = typeof earlier === 'string' ? [earlier] : earlier ?? [];
      const projects = chatProjects(ids.map((one) => view(one).session));
      // A build the person picked, or a chosen repository, settles what the request is about.
      const open = !picked && !repo ? projects.filter((one) => !one.latest.repo) : [];
      const guess = likelyProject(request, open);
      const from = picked ? view(picked).session : guess?.latest ?? view(ids.at(-1) ?? '').session;
      const same = from && from.repo?.name === repo?.name;
      const root = projects.find((one) => one.latest.id === from?.id)?.project ?? from?.project ?? from?.id;
      const about = note;
      const material = (locked?: readonly string[]) => [about, lockRule(locked), with_?.material].filter(Boolean).join('\n\n') || undefined;
      picked = note = undefined;
      const told: Given = { ...with_, material: material(same ? from.locked : undefined) };
      given.set(id, told);
      if (guess) {
        let current: typeof guess | undefined = guess;
        let moved = false;
        const used: string[] = [];
        const others = () => open.filter((one) => one !== current);
        routes.set(id, {
          projects: () => others().map(describeProject),
          // One move to the right project, and each other project's files once, so this always comes to an end.
          turnTo: async ({ project, use }) => {
            const chosen = project === 'new' ? undefined : others()[project - 1];
            // A project that is being worked on is taken as it is when that work has ended.
            const working = chosen && atWork(ids, chosen.project);
            const now = working ? await ended(working, stops.get(id)?.signal) : undefined;
            const other = chosen && now ? { ...chosen, latest: now } : chosen;
            if ((project !== 'new' && !other) || (working && !now)) return undefined;
            if (use && other) {
              const files = `The files of ${describeProject(other)}, to put into this project as the person asked:\n${Object.entries(other.latest.files).map(([name, body]) => `### ${name}\n\`\`\`\n${body}\n\`\`\``).join('\n\n')}`;
              if (used.includes(files)) return undefined;
              used.push(files);
              return { notes: used.join('\n\n') };
            }
            if (moved) return undefined;
            moved = true;
            current = chosen;
            // The steps hold this same object, so the rule about locked files follows the project.
            told.material = material(other?.latest.locked);
            return other ? { ...changeOf(other.latest, other.project, request), ...(Object.keys(other.latest.files).length ? {} : { status: 'planning' as const, plan: [] }) }
              : { status: 'planning', plan: [], base: undefined, history: undefined, all: undefined, locked: undefined, upload: undefined, removed: undefined, project: id };
          },
        });
      }
      // A second request while the first is still being built starts from what that one ends with, not from half of it.
      const after = same ? atWork(ids, root!) : undefined;
      const change: Partial<BuildSession> = same && !after ? changed(from, root!, request) : {};
      const session: BuildSession = { ...newBuildSession(id, request), ...workSkills(skills, forMedia(request, change.base, with_)), project: id, ...(after ? { project: root!, after } : change) };
      // Files carried over keep the map of the files that were never read.
      return run(repo ? { ...session, repo: same && session.base ? { ...repo, outline: from.repo?.outline } : repo } : session);
    },
    resume: (id: string) => { const { session, running } = view(id); return session && !running ? run(session) : Promise.resolve(); },
    stop: stopOne,
    /** Running, or waiting to try again by itself. */
    busy: (id: string) => stops.has(id) || retries.has(id),
    /** More words for a running build. 'same' when it already has them, false when no build is running. */
    add: (id: string, words: string): boolean | 'same' => {
      if (!stops.has(id)) return false;
      const said = words.replace(/\s+/g, ' ').trim().toLowerCase(), known = heard.get(id) ?? new Set<string>();
      if (known.has(said) || view(id).session?.request.replace(/\s+/g, ' ').trim().toLowerCase() === said) return 'same';
      heard.set(id, known.add(said));
      added.set(id, [...(added.get(id) ?? []), words]);
      return true;
    },
    /** The composer's own stop button stops a build, as it stops any other reply. */
    anyRunning: () => stops.size > 0 || retries.size > 0,
    stopAll: () => new Set([...stops.keys(), ...retries.keys()]).forEach(stopOne),
    /** A change the person made themselves, which can be undone like any other. */
    edit: (id: string, files: Record<string, string>) => {
      const { session, running } = view(id);
      if (running || !session) return;
      const next = { ...session, base: session.files, files, undone: false, past: [...(session.past ?? []), session.files].slice(-30), future: [] };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
    },
    /** Takes in the repository's newer files, keeping the person's own edits. Returns what changed and what clashed. */
    pull: async (id: string, branch?: string) => {
      const { session, running } = view(id);
      if (running || !session?.repo || !readRepository) return undefined;
      const repo = branch ? { ...session.repo, branch } : session.repo;
      // Every file changed here is read again, also one the first look leaves out, so another person's newer copy is never replaced unseen.
      const remote = await readRepository(repo, [...Object.keys(session.files).filter((name) => session.files[name] !== session.base?.[name]), ...(session.removed ?? [])]);
      const got = (repo.branch === session.repo.branch ? pullMerge : switchMerge)(session.base ?? {}, session.files, remote.files, session.removed);
      const next = { ...session, repo, base: got.base, files: got.files };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
      return got;
    },
    /** An error the finished preview raised goes back to the model once, without the person asking.
     *  The same error a second time is shown to them instead, so nothing is spent going round. */
    heal: (id: string, error: string) => {
      const { session, running } = view(id);
      if (running || session?.status !== 'done' || session.healed?.includes(messageOf(error))) return false;
      void run({ ...session, status: 'repairing', healed: [...(session.healed ?? []), messageOf(error)], check: { failures: ['The preview raised this while it was being used: ' + error], checked: [], unchecked: [] } });
      return true;
    },
    /** Locks a file against changes, or unlocks it. */
    lock: (id: string, name: string) => {
      const { session, running } = view(id);
      if (running || !session) return;
      const locked = session.locked?.includes(name) ? session.locked.filter((item) => item !== name) : [...(session.locked ?? []), name];
      const next = { ...session, locked };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
    },
    /** Puts back the change last stepped back from. */
    redo: (id: string) => {
      const { session, running } = view(id);
      if (running || !session?.future?.length) return;
      const files = session.future.at(-1)!;
      const next = { ...session, files, base: session.files, past: [...(session.past ?? []), session.files], future: session.future.slice(0, -1) };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
    },
    /** Takes a change back, or puts it back: the files before it and after it change places. No model call is made. */
    undo: (id: string) => {
      const { session, running } = view(id);
      if (running || !session?.base || session.repo || !Object.keys(session.base).length) return;
      if (session.past?.length) {
        const files = session.past.at(-1)!, past = session.past.slice(0, -1);
        const back = { ...session, files, base: past.at(-1) ?? session.files, past, future: [...(session.future ?? []), session.files] };
        saveSession(storage(), owner, back);
        put(id, { session: back, running: false });
        return;
      }
      const next = { ...session, files: session.base, base: session.files, undone: !session.undone };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
    },
    /** The next request changes this build instead of the newest one. */
    pick: (id: string, about?: string) => { picked = id; note = about; listeners.forEach((tell) => tell()); },
    picked: () => picked,
  };
}

/** An attached project's files are in this page; only what is not in them is asked of the server. */
export async function lookInUpload(id: string, need: Need, ask: (need: Need) => Promise<{ files: Record<string, string>; notes: string }>): Promise<{ files: Record<string, string>; notes: string }> {
  const project = openedProject(id);
  const own = need.read.length || need.search.length;
  const all = project && own ? { ...project.files, ...project.rest } : {};
  const files = project && own ? lookInProject(all, need.read, need.search) : {};
  const about = project && own ? lookupNotes(all, files, need.read, need.search) : '';
  const elsewhere = [need.web, need.app, need.docs, need.open, need.database, need.skill].some((list) => list?.length);
  const other = elsewhere ? await ask({ ...need, read: [], search: [] }) : { files: {}, notes: '' };
  const gone = own && !project ? 'The attached ZIP is no longer open in this page, so its other files cannot be read. If one is needed, ask for the ZIP to be attached again.' : '';
  return { files: { ...other.files, ...files }, notes: [gone, about, other.notes].filter(Boolean).join('\n\n') };
}

/** An attached project as the server needs it for a change that reaches all of it. */
function uploaded(id: string, now: Record<string, string>, words: readonly string[]) {
  const project = openedProject(id);
  if (!project) throw new Error('the attached ZIP is no longer open in this page, so it has to be attached again');
  return wholeProject(project, now, words);
}

/** Created in the browser on first use: saved builds go to IndexedDB on the reader's computer, not into the small localStorage. */
let saved: ReturnType<typeof createBuilderStore> | undefined;
/** Asks the browser not to clear saved builds when the disk fills up. It may say no; a download is still the only backup. */
const holdOn = () => { void globalThis.navigator?.storage?.persist?.().catch(() => {}); };
const kept = () => (saved ??= (holdOn(), createBuilderStore(browserDisk, window.localStorage, otherTabs(), () => builds.refresh())));

export const builds = createRunner(
  () => kept().store,
  async (repository, given, ids) => {
    const [{ apiFetch, apiFetchLines }, { modelSteps }] = await Promise.all([import('@/lib/api'), import('./modelSteps')]);
    const watch: NonNullable<Deps['watch']> = {};
    // One id for this whole build, sent with every step, so a slow build can be followed through the API's logs.
    const trace = crypto.randomUUID();
    const recorder = createBuildRecorder(trace, (record) => apiFetch('/api/build-runs', { method: 'POST', body: JSON.stringify(record) }));
    // Every step (each model call, look-up and check) is recorded with its time and outcome, counts only.
    return timedSteps({
      ...modelSteps(Object.assign((body: Record<string, unknown>, signal?: AbortSignal, alive?: () => void, turn?: { id: string; rejoin: boolean }) => {
        const release = stopOnServerWhenAborted(body.attempt, signal, (attempt) => apiFetch('/api/browser-builder/cancel', { method: 'POST', body: JSON.stringify({ attempt }) }));
        // How this person likes work done goes with each write, from their device, and what a reply learns comes back to it.
        return import('./deviceHabits').then(async ({ habitAccount, readHabits, keepHabit, keepLessons }) => {
        const account = await habitAccount();
        const habits = account && (body.step === 'write' || body.step === 'repair') ? readHabits(account).map((habit) => habit.text) : [];
        if (habits.length) body = { ...body, habits };
        // What has to be repaired is remembered, so a later build writes it right the first time. The words a repair adds about its own method are left out.
        if (account && body.step === 'repair' && Array.isArray(body.failures)) keepLessons(account, body.failures.filter((one): one is string => typeof one === 'string' && !/^(?:The last repair|This problem was still|\d+ repairs have)/.test(one)));
        return apiFetchLines(`/api/browser-builder/step${turn?.rejoin ? '?rejoin=1' : ''}`, body, signal,
        (line: Record<string, unknown>) => {
          if (typeof line.writing === 'string') watch.file?.(line.writing);
          else if (typeof line.text === 'string' && typeof line.add === 'string') watch.text?.(line.text, line.add);
          else if (Array.isArray(line.plan)) watch.plan?.(line.plan.filter((step): step is string => typeof step === 'string'));
          else if (typeof line.effort === 'string' || typeof line.thought === 'number') watch.reasoning?.({ ...(typeof line.effort === 'string' ? { effort: line.effort } : {}), ...(typeof line.thought === 'number' ? { characters: line.thought } : {}), ...(typeof line.again === 'number' ? { again: line.again } : {}) });
        }, alive, { 'X-Xroga-Trace': trace, ...(turn ? { 'X-Xroga-Turn': turn.id } : {}) }).then((answered) => {
        const learned = (answered as { learned?: { note: string; replaces?: string } } | undefined)?.learned;
        if (account && learned) keepHabit(account, learned);
        return answered;
        });
        }).finally(release);
      }, { stop: (id: string) => { void apiFetch('/api/browser-builder/step/stop', { method: 'POST', headers: { 'X-Xroga-Turn': id }, keepalive: true }).catch(() => undefined); } }), undefined, repository, undefined, given, undefined, undefined, ids),
      watch,
      report: (session, final) => recorder.record(session, final),
      look: async (need, repo, signal, upload) => {
        // Files of another build of this chat are read here, from the reader's own browser.
        const { readFromOtherBuilds } = await import('./given');
        const { rest, notes } = readFromOtherBuilds(need, given?.others);
        const ask = (what: Need) => apiFetch<{ files: Record<string, string>; notes: string }>('/api/browser-builder/look', { method: 'POST', body: JSON.stringify({ ...what, ...(repo ? { repo: repo.name, branch: repo.branch } : {}) }), signal });
        const found = !rest ? { files: {}, notes: '' } : upload ? await lookInUpload(upload, rest, ask) : await ask(rest);
        return { files: found.files, notes: [notes, found.notes].filter(Boolean).join('\n\n') };
      },
      across: async (change, repo, shown, held, signal, upload) => {
        const words = [...change.renames.map(([from]) => from), ...(change.moves ?? []).map(([from]) => from.split('/').at(-1)!.replace(/\.[^.]+$/, '')), ...change.rewrites.map((rule) => /[A-Za-z_][\w]{2,}/.exec(rule.search.replace(/\$+[A-Z_]+/g, ''))?.[0] ?? '')].filter(Boolean);
        words.push(...(change.edits ?? []).map((edit) => edit.search.split('\n').find((line) => line.trim())!.trim()));
        const whole = !repo && upload ? uploaded(upload, held, words) : undefined;
        const done = await apiFetch<Across>('/api/browser-builder/across', { method: 'POST', body: JSON.stringify({ ...change, ...(repo ? { repo: repo.name, branch: repo.branch } : {}), shown, held: whole?.files ?? held }), signal });
        return whole?.left.length ? { ...done, problems: [...done.problems, `These files hold the old form and were too many to change at once: ${whole.left.slice(0, 40).join(', ')}. Read them and change them.`] } : done;
      },
      uses: async (removed, repo, now, signal, upload) => {
        const whole = !repo && upload ? uploaded(upload, now, removed.map((item) => (item.name === '*' ? item.path.split('/').at(-1)!.replace(/\.[^.]+$/, '') : item.name))) : undefined;
        const held = whole?.files ?? now;
        const uses = (await apiFetch<{ uses?: StillUsed[] }>('/api/browser-builder/across', { method: 'POST', body: JSON.stringify({ renames: [], rewrites: [], removed, shown: [], held, ...(repo ? { repo: repo.name, branch: repo.branch } : {}) }), signal })).uses ?? [];
        if (!uses.length && whole?.left.length) throw new Error(`these files were too many to check at once: ${whole.left.slice(0, 20).join(', ')}`);
        return uses;
      },
      // The media engine is large, so it is loaded only for a build that uses media.
      assets: async (files, signal, onMaking) => {
        const { assetPlaces, withAssets } = await import('./assets');
        return assetPlaces(files).size ? withAssets(files, async (...args) => (await import('./assetMaker')).makeAssets(...args), signal, onMaking) : { files, failures: [] };
      },
      check: checkInBrowser,
      picture: (files, signal, timed) => lookAtGame(files, signal, undefined, timed),
      packages: (packages, signal) => apiFetch('/api/browser-builder/packages', { method: 'POST', body: JSON.stringify({ packages }), signal }),
      syntax: checkSyntax,
      database: checkDatabase,
    }, (step) => recorder.step(step));
  },
  async (repo, also = []) => {
    const { apiFetch } = await import('@/lib/api');
    const read = await apiFetch<{ files: Record<string, string>; outline?: string }>('/api/browser-builder/repository?' + new URLSearchParams({ repo: repo.name, branch: repo.branch }));
    return { ...read, files: { ...await readNamed(also.filter((name) => read.files[name] === undefined), (names) =>
      apiFetch('/api/browser-builder/look', { method: 'POST', body: JSON.stringify({ repo: repo.name, branch: repo.branch, read: names }) })), ...read.files } };
  },
  () => kept().ready,
);
