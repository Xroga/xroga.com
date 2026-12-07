/**
 * Runs builds for the chat. A build belongs to this tab, not to one chat view, so reading another chat does not stop
 * it. The chat message only names the build; the work is read from here.
 */
import { checkInBrowser } from './browserCheck';
import { projectKind } from './programs';
import { newBuildSession, runBuild, type BuildSession, type BuilderDeps } from './loop';
import { loadSessions, saveSession } from './sessionStore';

/** The newest build named in a chat, if there is one. */
export function lastBuildId(messages: ReadonlyArray<{ role: string; content: string }>): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const found = messages[i]!.role === 'assistant' && /^```xroga-build\n([0-9a-f-]{36})\n```/i.exec(messages[i]!.content);
    if (found) return found[1];
  }
}

export interface BuildView { session?: BuildSession; running: boolean; problem?: string }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Repo = NonNullable<BuildSession['repo']>;
type Deps = Pick<BuilderDeps, 'plan' | 'write' | 'repair' | 'check'>;

const NOT_RUN = 'This project has its own build or run step, which can’t run in the browser yet, so the change was not run.';

export function createRunner(storage: () => Store, deps: (repository: boolean, outline?: string) => Promise<Deps>, readRepository?: (repo: Repo) => Promise<{ files: Record<string, string>; outline?: string }>) {
  const views = new Map<string, BuildView>();
  const stops = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  let owner = '';
  const put = (id: string, view: BuildView) => { views.set(owner + '/' + id, view); listeners.forEach((tell) => tell()); };
  const view = (id: string): BuildView => {
    const known = views.get(owner + '/' + id);
    if (known) return known;
    const saved: BuildView = { session: owner ? loadSessions(storage(), owner).find((item) => item.id === id) : undefined, running: false };
    views.set(owner + '/' + id, saved);
    return saved;
  };
  const run = async (start: BuildSession) => {
    const mine = owner;
    const controller = new AbortController();
    stops.set(start.id, controller);
    put(start.id, { session: start, running: true });
    const show = (session: BuildSession, running: boolean, problem?: string) => { if (owner === mine) put(session.id, { session, running, problem }); };
    let latest = start;
    try {
      if (start.repo && !start.base) {
        if (!readRepository) throw new Error('The repository could not be read.');
        const read = await readRepository(start.repo);
        latest = start = { ...start, base: read.files, repo: { ...start.repo, outline: read.outline } };
        show(start, true);
      }
      saveSession(storage(), mine, start);
      const steps = await deps(Boolean(start.repo), start.repo?.outline);
      const finished = await runBuild(start, {
        ...steps,
        // A repository that is not a plain web page is not claimed to have been run.
        check: start.repo ? async (files, signal) => (projectKind(files) === 'other' ? { failures: [], checked: [], unchecked: [NOT_RUN] } : steps.check(files, signal)) : steps.check,
        save: async (next) => saveSession(storage(), mine, next),
        onChange: (next) => { latest = next; show(next, true); },
      }, controller.signal);
      show(finished, false);
    } catch (error) {
      show(latest, false, error instanceof Error ? error.message : 'The build stopped.');
    } finally {
      stops.delete(start.id);
    }
  };
  return {
    view,
    subscribe: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
    /** A different account starts from its own saved builds; the last account's work is stopped. */
    setOwner: (next: string) => {
      if (next === owner) return;
      stops.forEach((controller) => controller.abort());
      owner = next;
      views.clear();
      listeners.forEach((tell) => tell());
    },
    /** `earlier` names the build this request changes; its files are the starting point. */
    start: (id: string, request: string, earlier?: string, repo?: Repo) => {
      const from = earlier ? view(earlier).session : undefined;
      const base = from && Object.keys(from.files).length ? from.files : undefined;
      const same = from && from.repo?.name === repo?.name;
      const session = newBuildSession(id, request, same ? base : undefined);
      // Files carried over keep the map of the files that were never read.
      return run(repo ? { ...session, repo: same && base ? { ...repo, outline: from.repo?.outline } : repo } : session);
    },
    resume: (id: string) => { const { session, running } = view(id); return session && !running ? run(session) : Promise.resolve(); },
    stop: (id: string) => stops.get(id)?.abort(),
  };
}

export const builds = createRunner(
  () => window.localStorage,
  async (repository, outline) => {
    const [{ apiFetch }, { modelSteps }] = await Promise.all([import('@/lib/api'), import('./modelSteps')]);
    return { ...modelSteps((body, signal) => apiFetch('/api/browser-builder/step', { method: 'POST', body: JSON.stringify(body), signal }), undefined, repository, outline), check: checkInBrowser };
  },
  async (repo) => {
    const { apiFetch } = await import('@/lib/api');
    return apiFetch<{ files: Record<string, string>; outline?: string }>('/api/browser-builder/repository?' + new URLSearchParams({ repo: repo.name, branch: repo.branch }));
  },
);
