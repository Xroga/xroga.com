/**
 * The builder as one of the lead agent's workers (RFC-003). The builder keeps its own plan, run and repair loop in
 * this browser; the lead gives it the job, waits, and reads back what it made and what was checked.
 */
import { runPlan, runWords } from '@/lib/browserBuilder/runPlan';
import type { ToolAnswer } from './agent';
import type { BuildSession, Given } from '../browserBuilder/loop';
import { projectZip } from '../projectZip';
import { addArtifact, markDone, type Notes } from './checkpoint';

export interface Builder {
  start(id: string, request: string, earlier?: string | readonly string[], repo?: NonNullable<BuildSession['repo']>, given?: Given): Promise<void>;
  view(id: string): { session?: BuildSession; running: boolean; problem?: string };
  stop(id: string): void;
}

/** What the chat knows that a build needs: the build it changes, the chosen repository and what came with the request. */
export interface BuildLink {
  buildId?: string;
  /** Every build of this chat, oldest first, so a change reaches the product it is about. */
  chat?: string[];
  /** The person's own message. It is what gets built; the lead's task only adds details to it. */
  asked?: string;
  repo?: NonNullable<BuildSession['repo']>;
  given?: Given;
  /** Told as soon as a build starts, so the answer shows its work while it runs. */
  onBuild?(id: string): void;
  /** The notes of the chat this work belongs to, which may no longer be the one open. */
  notes?: Notes;
}

export async function runBuildTool(args: Record<string, unknown>, link: BuildLink, signal: AbortSignal, builder: Builder, newId: () => string = () => crypto.randomUUID()): Promise<ToolAnswer> {
  const task = String(args.task ?? '').trim().slice(0, 100_000);
  if (!task) return { ok: false, error: 'Say what to build: build needs {task}.' };
  signal.throwIfAborted();
  const id = newId();
  const stop = () => builder.stop(id);
  signal.addEventListener('abort', stop, { once: true });
  try {
    link.onBuild?.(id);
    const asked = link.asked?.trim();
    const request = asked ? `${asked.slice(0, 99_000)}\n\n(Build only the website or software. The rest of this message, such as sending email, saving files or setting up accounts, is done by other parts of Xroga: do not build it, mention it on the page or count it as missing.)` : task;
    const given = asked && task !== asked
      ? { ...link.given, material: [`Details for this build, such as facts and data to use (not extra features):\n${task}`, link.given?.material].filter(Boolean).join('\n\n').slice(0, 40_000) }
      : link.given;
    const running = builder.start(id, request, link.chat?.length ? link.chat : link.buildId, link.repo, given);
    await running;
  } finally {
    signal.removeEventListener('abort', stop);
  }
  signal.throwIfAborted();
  const { session, problem } = builder.view(id);
  if (session && Object.keys(session.files).length) { link.buildId = id; link.chat?.push(id); }
  if (!session || session.status !== 'done' || problem) {
    return { ok: false, error: problem ?? session?.question ?? 'The build did not finish.' };
  }
  const files = Object.keys(session.files).sort();
  markDone(`Builder made: ${task.slice(0, 300)}`, undefined, link.notes);
  addArtifact(`Build in this chat with ${files.join(', ').slice(0, 500)}`, link.notes);
  return { ok: true, result: { files, checked: session.check?.checked ?? [], notChecked: session.check?.unchecked ?? [] } };
}

/** One line for the lead about the build this chat already has, so a later "save it" does not build again. */
export function builtNote(buildId: string | undefined, builder: Builder): string[] {
  const session = buildId ? builder.view(buildId).session : undefined;
  const files = Object.keys(session?.files ?? {}).sort();
  if (!session || !files.length) return [];
  const plan = runPlan(session.files);
  return [`Already built in this chat, and save_build saves it: "${session.request.slice(0, 4_000)}" (files: ${files.join(', ').slice(0, 500)})`, ...(plan ? [runWords(plan)] : [])];
}

/** The files of a build as one archive, for the computer helper to write and unpack. */
export async function buildArchive(buildId: string | undefined, builder: Builder): Promise<{ blob: Blob; filename: string } | undefined> {
  const session = buildId ? builder.view(buildId).session : undefined;
  const files = Object.entries(session?.files ?? {}).map(([path, content]) => ({ path, content }));
  if (!session || !files.length) return undefined;
  return { blob: new Blob([await projectZip(files) as BlobPart], { type: 'application/zip' }), filename: 'source.zip' };
}
