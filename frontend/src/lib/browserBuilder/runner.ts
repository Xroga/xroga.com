/**
 * Runs builds for the chat. A build belongs to this tab, not to one chat view, so reading another chat does not stop
 * it. The chat message only names the build; the work is read from here.
 */
import { stopOnServerWhenAborted } from './stopOnServer';
import { announce } from '../work/leases';
import { pullMerge, switchMerge } from './gitSync';
import { checkDatabase, checkInBrowser, checkSyntax, NOT_RUN } from './browserCheck';
import { dataWarnings, missingImports, staticProblems } from './guards';
import { projectKind } from './programs';
import { runPlan, runWords } from './runPlan';
import { createBuildRecorder, timedSteps } from './buildRecorder';
import { newBuildSession, runBuild, type BuildSession, type BuilderDeps, type Given } from './loop';
import { loadSessions, saveSession } from './sessionStore';
import { browserDisk, createBuilderStore } from './builderStore';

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
type Deps = Pick<BuilderDeps, 'plan' | 'write' | 'repair' | 'check' | 'look' | 'watch'> & { syntax?: BuilderDeps['check']; database?: typeof checkDatabase; /** Tells the server how the build is going; never waited on. */ report?: (session: BuildSession, final?: boolean) => void };

export function createRunner(storage: () => Store, deps: (repository: boolean, given?: Given) => Promise<Deps>, readRepository?: (repo: Repo) => Promise<{ files: Record<string, string>; outline?: string }>, ready?: () => Promise<void>) {
  const views = new Map<string, BuildView>();
  const stops = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  let owner = '';
  let picked: string | undefined;
  let note: string | undefined;
  const given = new Map<string, Given>();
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
  const run = async (start: BuildSession) => {
    const mine = owner;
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
    let cut = false;
    try {
      if (start.repo && !start.base) {
        if (!readRepository) throw new Error('The repository could not be read.');
        const read = await readRepository(start.repo);
        latest = start = { ...start, base: read.files, repo: { ...start.repo, outline: read.outline } };
        show(start, true);
      }
      saveSession(storage(), mine, start);
      const steps = await deps(Boolean(start.repo), given.get(start.id));
      const finished = await runBuild(start, {
        ...steps,
        // A repository that is not a plain web page is not claimed to have been run.
        check: async (files, signal) => {
          // Only what this build touched is read, so mistakes that were already there are not its failures.
          const changed = () => Object.fromEntries(Object.entries(files).filter(([name, body]) => latest.base?.[name] !== body));
          const ran = !(start.repo && projectKind(files) === 'other') ? await steps.check(files, signal)
            : steps.syntax ? await steps.syntax(changed(), signal) : { failures: [], checked: [], unchecked: [NOT_RUN] };
          // What cannot run in a browser is said together with how to run it on a computer.
          const plan = projectKind(files) === 'other' ? runPlan(files) : undefined;
          if (plan) ran.unchecked = [...ran.unchecked, runWords(plan)];
          const branch = await steps.database?.(files, latest.base, signal);
          if (branch) { ran.failures = [...ran.failures, ...branch.failures]; ran.checked = [...ran.checked, ...branch.checked]; ran.unchecked = [...ran.unchecked, ...branch.unchecked]; }
          const warnings = dataWarnings(files, latest.base);
          if (warnings.length) ran.unchecked = [...warnings, ...ran.unchecked];
          // Only a run shows an import of a file that is not there; what cannot run is read for it.
          const found = [...(projectKind(files) === 'other' ? missingImports(files, latest.base, latest.repo?.outline) : []), ...staticProblems(files, latest.base)];
          return found.length ? { ...ran, failures: [...found, ...ran.failures] } : ran;
        },
        save: async (next) => saveSession(storage(), mine, next),
        onChange: (next) => { latest = next; show(next, true); steps.report?.(next); },
      }, controller.signal);
      show(finished, false);
      steps.report?.(finished, true);
    } catch (error) {
      // A lost connection is not an ending: the build carries on once it is back.
      cut = !controller.signal.aborted && (error instanceof TypeError || globalThis.navigator?.onLine === false);
      show(latest, false, error instanceof Error ? error.message : 'The build stopped.');
    } finally {
      if (!cut) mark(liveKey(mine, start.id), '');
      release();
      over();
      stops.delete(start.id);
      listeners.forEach((tell) => tell());
    }
  };
  /** Builds cut off by a reload, a restart or a lost connection start again from what was saved. */
  const carryOn = () => {
    if (!owner) return;
    for (const session of loadSessions(storage(), owner)) {
      if (session.status !== 'done' && session.status !== 'needs_reader' && session.status !== 'cancelled' && !stops.has(session.id) && storage().getItem(liveKey(owner, session.id))) void run(session);
    }
  };
  globalThis.window?.addEventListener?.('online', carryOn);
  return {
    view,
    carryOn,
    subscribe: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
    /** A different account starts from its own saved builds; the last account's work is stopped. */
    setOwner: (next: string) => {
      if (next === owner) return;
      picked = note = undefined;
      stops.forEach((controller) => controller.abort());
      owner = next;
      views.clear();
      listeners.forEach((tell) => tell());
      // Saved builds are loaded from the browser's own storage first, then any cut off by a reload go on.
      if (ready) void ready().then(() => { if (owner !== next) return; views.clear(); listeners.forEach((tell) => tell()); carryOn(); });
      else carryOn();
    },
    /** `earlier` names the build this request changes; its files are the starting point. */
    start: (id: string, request: string, earlier?: string, repo?: Repo, with_?: Given, skills?: string[]) => {
      const chosen = picked ?? earlier;
      const locked = (chosen ? view(chosen).session?.locked : undefined) ?? [];
      const rule = locked.length ? `The person locked these files. Do not change them: ${locked.join(', ')}` : '';
      const told = note || rule ? { ...with_, material: [note, rule, with_?.material].filter(Boolean).join('\n\n') } : with_;
      if (told) given.set(id, told);
      picked = note = undefined;
      const from = chosen ? view(chosen).session : undefined;
      const base = from && Object.keys(from.files).length ? from.files : undefined;
      const same = from && from.repo?.name === repo?.name;
      const session = { ...newBuildSession(id, request, same ? base : undefined), ...(same && locked.length ? { locked } : {}), ...(skills?.length ? { skills } : {}) };
      // Files carried over keep the map of the files that were never read.
      // The first request and the most recent ones are kept, as the ends matter most.
      const asked = from && same !== false ? [...(from.history ?? []), from.request + (from.question ? ` (you asked: ${from.question})` : '')].map((item) => item.slice(0, 2_000)) : [];
      const history = asked.length > 12 ? [asked[0]!, ...asked.slice(-11)] : asked;
      const next = history.length ? { ...session, history } : session;
      return run(repo ? { ...next, repo: same && base ? { ...repo, outline: from.repo?.outline } : repo } : next);
    },
    resume: (id: string) => { const { session, running } = view(id); return session && !running ? run(session) : Promise.resolve(); },
    stop: (id: string) => stops.get(id)?.abort(),
    /** The composer's own stop button stops a build, as it stops any other reply. */
    anyRunning: () => stops.size > 0,
    stopAll: () => stops.forEach((controller) => controller.abort()),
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
      const remote = await readRepository(repo);
      const got = (repo.branch === session.repo.branch ? pullMerge : switchMerge)(session.base ?? {}, session.files, remote.files);
      const next = { ...session, repo, base: got.base, files: got.files };
      saveSession(storage(), owner, next);
      put(id, { session: next, running: false });
      return got;
    },
    /** An error the finished preview raised goes back to the model once, without the person asking.
     *  The same error a second time is shown to them instead, so nothing is spent going round. */
    heal: (id: string, error: string) => {
      const { session, running } = view(id);
      if (running || session?.status !== 'done' || session.healed?.includes(error)) return false;
      void run({ ...session, status: 'repairing', healed: [...(session.healed ?? []), error], check: { failures: ['The preview raised this while it was being used: ' + error], checked: [], unchecked: [] } });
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

/** Created in the browser on first use: saved builds go to IndexedDB on the reader's computer, not into the small localStorage. */
let saved: ReturnType<typeof createBuilderStore> | undefined;
const kept = () => (saved ??= createBuilderStore(browserDisk, window.localStorage));

export const builds = createRunner(
  () => kept().store,
  async (repository, given) => {
    const [{ apiFetch, apiFetchLines }, { modelSteps }] = await Promise.all([import('@/lib/api'), import('./modelSteps')]);
    const watch: NonNullable<Deps['watch']> = {};
    // One id for this whole build, sent with every step, so a slow build can be followed through the API's logs.
    const trace = crypto.randomUUID();
    const recorder = createBuildRecorder(trace, (record) => apiFetch('/api/build-runs', { method: 'POST', body: JSON.stringify(record) }));
    // Every step (each model call, look-up and check) is recorded with its time and outcome, counts only.
    return timedSteps({
      ...modelSteps((body, signal, alive) => {
        const release = stopOnServerWhenAborted(body.attempt, signal, (attempt) => apiFetch('/api/browser-builder/cancel', { method: 'POST', body: JSON.stringify({ attempt }) }));
        return apiFetchLines('/api/browser-builder/step', body, signal,
        (line) => {
          if (typeof line.writing === 'string') watch.file?.(line.writing);
          else if (typeof line.text === 'string' && typeof line.add === 'string') watch.text?.(line.text, line.add);
          else if (Array.isArray(line.plan)) watch.plan?.(line.plan.filter((step): step is string => typeof step === 'string'));
          else if (typeof line.effort === 'string' || typeof line.thought === 'number') watch.reasoning?.({ ...(typeof line.effort === 'string' ? { effort: line.effort } : {}), ...(typeof line.thought === 'number' ? { characters: line.thought } : {}) });
        }, alive, { 'X-Xroga-Trace': trace }).finally(release);
      }, undefined, repository, undefined, given),
      watch,
      report: (session, final) => recorder.record(session, final),
      look: async (need, repo, signal) => {
        // Files of another build of this chat are read here, from the reader's own browser.
        const { readFromOtherBuilds } = await import('./given');
        const { rest, notes } = readFromOtherBuilds(need, given?.others);
        const found = rest ? await apiFetch<{ files: Record<string, string>; notes: string }>('/api/browser-builder/look', { method: 'POST', body: JSON.stringify({ ...rest, ...(repo ? { repo: repo.name, branch: repo.branch } : {}) }), signal }) : { files: {}, notes: '' };
        return { files: found.files, notes: [notes, found.notes].filter(Boolean).join('\n\n') };
      },
      check: checkInBrowser,
      syntax: checkSyntax,
      database: checkDatabase,
    }, (step) => recorder.step(step));
  },
  async (repo) => {
    const { apiFetch } = await import('@/lib/api');
    return apiFetch<{ files: Record<string, string>; outline?: string }>('/api/browser-builder/repository?' + new URLSearchParams({ repo: repo.name, branch: repo.branch }));
  },
  () => kept().ready,
);
