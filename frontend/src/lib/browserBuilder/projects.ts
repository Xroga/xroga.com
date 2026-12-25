/**
 * The products one chat holds. Each build is a new version of one product; a chat may make a website, then a game, then
 * come back to the website. Versions of a product share its `project`, so a change never lands in another one's files.
 */
import type { BuildSession } from './loop';
import { recall, recallWords } from './recall';
import { rulesIn } from '../standingRules';

export interface ChatProject { project: string; latest: BuildSession; about: string; words: Set<string> }

const askedBefore = (session: BuildSession) => session.all ?? session.history ?? [];

/** The projects of a chat, the one worked on last at the end. Builds this device does not hold are left out. */
export function chatProjects(builds: ReadonlyArray<BuildSession | undefined>): ChatProject[] {
  const found = new Map<string, ChatProject>();
  let last: string | undefined;
  for (const session of builds) {
    if (!session) continue;
    // Builds saved before projects were recorded: one that changed an earlier build belongs to it.
    const project = session.project ?? (last && (session.base || session.history?.length) ? last : session.id);
    last = project;
    const before = found.get(project);
    // A version that made no files does not replace one that did; a first attempt that made none can still be asked again.
    if (before && !Object.keys(session.files).length) continue;
    const requests = [...askedBefore(session), session.request];
    found.delete(project);
    found.set(project, { project, latest: session, about: before?.about ?? requests[0]!, words: recallWords([...requests, before?.about ?? ''].join(' ')) });
  }
  return [...found.values()];
}

/** One line on a project, for the model to tell it from the others. */
export const describeProject = ({ about, latest }: ChatProject): string =>
  `“${about.replace(/\s+/g, ' ').slice(0, 240)}” (files: ${Object.keys(latest.files).sort().join(', ').slice(0, 240) || 'none yet'})`;

/**
 * Which project's files to show first: the one worked on last, unless the request uses words that only another one has.
 * It is a first guess that saves a turn; the model that reads the files has the last word.
 */
export function likelyProject(request: string, projects: readonly ChatProject[]): ChatProject | undefined {
  const asked = recallWords(request);
  const score = (one: ChatProject) => [...asked].filter((word) => one.words.has(word) && !projects.some((other) => other !== one && other.words.has(word))).length;
  return [...projects].reverse().reduce<ChatProject | undefined>((best, one) => (!best || score(one) > score(best) ? one : best), undefined);
}

/** What a session takes from the build it changes. */
export function changeOf(from: BuildSession, project: string, request: string): Pick<BuildSession, 'base' | 'history' | 'all' | 'locked' | 'project' | 'far' | 'removed' | 'upload'> {
  // Every earlier request is kept with the build; what is sent is the first, the most recent and any older one that
  // bears on this request, so a requirement given long ago is not lost by position alone.
  const asked = [...askedBefore(from), from.request + (from.question ? ` (you asked: ${from.question})` : '')].map((item) => item.slice(0, 2_000));
  const history = recall(asked, (item) => item, request, 11, 4, (item) => rulesIn(item).length > 0);
  return {
    base: Object.keys(from.files).length ? from.files : undefined, project,
    history: history.length ? history : undefined, all: asked.length > history.length ? asked : undefined,
    locked: from.locked?.length ? from.locked : undefined,
    far: from.far?.length ? from.far : undefined,
    // What was taken away earlier and not saved yet still has to leave the repository or ZIP.
    removed: (from.repo || from.upload) && from.removed?.length ? from.removed.filter((name) => from.files[name] === undefined) : undefined,
    upload: from.upload,
  };
}

export const lockRule = (locked?: readonly string[]) => (locked?.length ? `The person locked these files. Do not change them: ${locked.join(', ')}` : '');
