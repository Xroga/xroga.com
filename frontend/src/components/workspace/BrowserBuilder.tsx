'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api, apiFetch } from '@/lib/api';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import { downloadProject } from '@/lib/projectZip';
import { localName, sitePage } from '@/lib/browserBuilder/browserCheck';
import type { BuildStatus } from '@/lib/browserBuilder/loop';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { repositoryName, usesSupabase, withSupabase, type SupabasePublic } from '@/lib/browserBuilder/services';
import { builds, type BuildView } from '@/lib/browserBuilder/runner';
import { errorNote, pickedNote, readPointer, reword, withPointer, type Picked } from '@/lib/browserBuilder/pointer';
// A build answers in the same presentation as every other Xroga answer: its text, icons, code blocks and badges.
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';

// The renderer every chat answer uses. Loaded when first drawn: it brings its own styles and imports this file back.
const BuildPlanCard = dynamic(() => import('./BuildPlanCard'));
const Answer = dynamic(() => import('@/lib/formatAiMarkdown').then((module) => module.FormattedAiMarkdown));

const STATUS: Record<BuildStatus, string> = {
  planning: 'Planning', writing: 'Writing the files', checking: 'Running and checking it', repairing: 'Fixing what failed',
  done: 'Done', needs_reader: 'Needs you', cancelled: 'Stopped',
};
const NONE: BuildView = { running: false };
const button = 'inline-flex min-h-9 items-center gap-2 rounded-lg border border-black/15 px-3 text-xs font-medium transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-white/20 dark:hover:bg-white/10';
const STATUS_MARK: Record<BuildStatus, string> = {
  planning: '{route blue}', writing: '{file-code violet}', checking: '{flask-conical teal}', repairing: '{wrench orange}',
  done: '{circle-check green}', needs_reader: '{circle-help orange}', cancelled: '{circle-stop red}',
};
const line = (text: string) => text.replace(/\s+/g, ' ').trim();
const list = (items: readonly string[], mark: string) => items.map((item) => `- ${mark} ${line(item)}`).join('\n');
const BuildPreviewPanel = dynamic(() => import('./BuildPreviewPanel').then((module) => module.BuildPreviewPanel));
const BuildFilesCard = dynamic(() => import('./BuildFilesCard'));
/** Plans longer than this are work worth showing; a small job is just done. The check step is not counted. */
const PLAN_WORTH_SHOWING = 3;

// Only one preview is open at a time, whichever build it belongs to.
let openPreview: string | undefined;
const previewListeners = new Set<() => void>();
// The room beside the chat is made here, not by the message: narrowing the chat draws its messages again,
// so anything a message held, or undid when it left, would close the panel as it opened.
const showPreview = (id: string | undefined) => {
  openPreview = id;
  if (id) document.body.dataset.buildPreview = 'open'; else delete document.body.dataset.buildPreview;
  previewListeners.forEach((listen) => listen());
};
/** Builds seen working in this tab, so the preview opens once when one of them finishes. */
const seenWorking = new Set<string>();
const watchPreview = (listen: () => void) => { previewListeners.add(listen); return () => { previewListeners.delete(listen); }; };

/** One build inside the chat answer. It is run and checked in the reader's own browser (RFC-001). */
export function BrowserBuild({ id }: { id: string }) {
  const { session, running, problem } = useSyncExternalStore(builds.subscribe, () => builds.view(id), () => NONE);
  const [saved, setSaved] = useState<{ note: string; link?: string; busy?: boolean; publish?: string }>();
  const [project, setProject] = useState<SupabasePublic>({});
  const frame = useRef<HTMLIFrameElement>(null);
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const [pointing, setPointing] = useState(false);
  const [part, setPart] = useState<Picked>();
  const [raised, setRaised] = useState<string>();
  const [words, setWords] = useState('');
  /** The page of the site being looked at, and the link just pressed in it. */
  const [shown, setShown] = useState<string>();
  const [asked, setAsked] = useState<{ to: string }>();
  const previewOpen = useSyncExternalStore(watchPreview, () => openPreview === id, () => false);
  const closePreview = useCallback(() => showPreview(undefined), []);
  // A build that finishes while the reader is watching opens its preview beside the chat.
  useEffect(() => {
    if (running) seenWorking.add(id);
    else if (session?.status === 'done' && seenWorking.delete(id)) showPreview(id);
  }, [id, running, session?.status]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const got = readPointer(event.data, nonce);
      if (got?.picked) { setPart(got.picked); setWords(got.picked.text); setPointing(false); builds.pick(id, pickedNote(got.picked)); }
      if (got?.error) setRaised(got.error);
      if (got?.go) setAsked({ to: got.go });
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, [id, nonce]);
  const point = (on: boolean) => { setPointing(on); frame.current?.contentWindow?.postMessage({ xrogaPoint: nonce, on }, '*'); };
  const needsSupabase = Boolean(session && usesSupabase(session.files));
  useEffect(() => {
    if (needsSupabase) void apiFetch<SupabasePublic>('/api/browser-builder/supabase').then(setProject).catch(() => undefined);
  }, [needsSupabase]);
  const files = useMemo(() => withSupabase(session?.files ?? {}, project), [session, project]);
  const preview = useMemo(() => {
    const page = session && (sitePage(files, shown && files[shown] !== undefined ? shown : undefined));
    return page ? withPointer(withMemoryStorage(page), nonce) : '';
  }, [session, files, shown, nonce]);
  useEffect(() => {
    const name = asked && localName(asked.to, shown && files[shown] !== undefined ? shown : 'index.html');
    const found = name === undefined ? undefined : [name, `${name}.html`].find((file) => /\.html?$/i.test(file) && files[file] !== undefined);
    if (found) setShown(found);
    if (asked) setAsked(undefined);
  }, [asked, shown, files]);
  // A new version of the page starts with nothing pointed at or raised.
  useEffect(() => { setPointing(false); setPart(undefined); setRaised(undefined); }, [preview]);
  const program = useMemo(() => (session ? programDocument(files, 'preview') : undefined), [session, files]);
  if (!session) return <p>This build was made in another browser, so its files are not here.</p>;
  const page = shown && session.files[shown] !== undefined ? shown : 'index.html';
  const reworded = part && !session.repo && words.trim() !== part.text ? reword(session.files, page, part.text, words) : undefined;
  const names = Object.keys(session.files).sort();
  const open = !['done', 'needs_reader', 'cancelled'].includes(session.status);

  const changed = session.repo ? names.filter((name) => session.base?.[name] !== session.files[name]) : [];
  // The push goes through the same approval as any other write to the reader's repository.
  const save = async () => {
    setSaved({ note: 'Saving…', busy: true });
    try {
      const result = await api.github.pushBuild({ repoName: session.repo!.name, branch: session.repo!.branch, incremental: true, files: changed.map((path) => ({ path, content: files[path]! })) });
      setSaved(result.needsConfirmation ? { note: 'Review and approve the change', link: result.reviewUrl }
        : { note: 'Saved to GitHub', link: result.pullRequestUrl ?? result.githubRepoUrl });
    } catch (error) {
      setSaved({ note: error instanceof Error ? error.message : 'The change could not be saved.' });
    }
  };

  // A new build gets its own private repository; Vercel then publishes it from the reader's own account.
  const saveNew = async () => {
    setSaved({ note: 'Preparing…', busy: true });
    try {
      const result = await apiFetch<{ needsConfirmation: boolean; reviewUrl?: string; repoName: string; repoUrl: string }>('/api/browser-builder/repository',
        { method: 'POST', body: JSON.stringify({ name: repositoryName(session.request), files: names.map((path) => ({ path, content: files[path]! })) }) });
      setSaved({ note: result.needsConfirmation ? 'Approve creating ' + result.repoName : 'Saved to ' + result.repoName,
        link: result.needsConfirmation ? result.reviewUrl : result.repoUrl,
        publish: 'https://vercel.com/new/import?s=' + encodeURIComponent('https://github.com/' + result.repoName) });
    } catch (error) {
      setSaved({ note: error instanceof Error ? error.message : 'The build could not be saved.' });
    }
  };

  return <section aria-live="polite" className="xroga-native-openui" dir="auto" style={{ display: 'grid', gap: 12 }}>
    {/* A plan is its own card, and only for work with enough parts to need one. */}
    {session.plan.length - 1 > PLAN_WORTH_SHOWING ? <BuildPlanCard plan={session.plan} /> : null}
    {running ? <div className="iui-markdown"><MarkdownBlocks text={`${STATUS_MARK[session.status]} ${STATUS[session.status]}`} /></div> : null}
    {!running && (session.status !== 'done' || session.check?.failures.length) ? <p><span className="xv-badge" data-tone="orange">{session.status === 'done' ? 'Partly done' : open ? 'Paused' : STATUS[session.status]}</span></p> : null}
    {session.question ? <div className="iui-markdown"><MarkdownBlocks text={session.question} /></div> : null}
    {problem ? <p role="alert">{problem}</p> : null}
    {session.report && !running ? <Answer content={session.report} /> : null}
    {(preview || program) && !running ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-black/15 px-3 py-2 text-sm dark:border-white/15">
      <span className="min-w-0 flex-1 truncate font-medium">{program ? 'Your program is ready' : 'Your preview is ready'}</span>
      <button type="button" className={button} aria-pressed={previewOpen} onClick={() => showPreview(previewOpen ? undefined : id)}>{previewOpen ? 'Close preview' : 'Open preview'}</button>
    </div> : null}
    {previewOpen && (preview || program) ? <BuildPreviewPanel title={program ? 'Running' : page} onClose={closePreview}>
      {program ? <iframe key={program} title="The build running" sandbox="allow-scripts" src={RUN_FRAME}
        onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: program }, '*')} />
        : <iframe ref={frame} title="Preview of the build" sandbox="allow-scripts allow-forms" srcDoc={preview} />}
      {!program && !running ? <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={button} aria-pressed={pointing} onClick={() => point(!pointing)}>{pointing ? 'Click a part of the preview (press again to cancel)' : 'Point at a part to change'}</button>
        {part && builds.picked() === id ? <span>Selected {part.text ? `“${part.text.slice(0, 60)}”` : `a ${part.tag}`}. Type the change in the chat.</span> : null}
        {part && !session.repo && reword(session.files, page, part.text, 'x') ? <span className="flex flex-wrap items-center gap-2">
          <input aria-label="New words for the selected part" value={words} onChange={(event) => setWords(event.target.value)} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }} />
          <button type="button" className={button} disabled={!reworded} onClick={() => { if (reworded) { builds.edit(id, reworded); builds.pick(id); } }}>Change the words</button>
        </span> : null}
      </div> : null}
    </BuildPreviewPanel> : null}
    {raised && !running ? <p role="alert">The preview raised: {raised}{' '}
      <button type="button" className={button} onClick={() => builds.pick(id, errorNote(raised))}>Fix with my next message</button></p> : null}
    {running ? null : <BuildFilesCard names={session.repo ? changed : names} base={session.base} files={session.files} />}
    {session.check && !running ? <div className="iui-markdown"><MarkdownBlocks text={[
      session.check.failures.length ? '### {circle-x red} Failed\n' + list(session.check.failures, '{circle-x red}') : '',
      session.check.checked.length ? '### {shield-check green} Checked\n' + list(session.check.checked, '{circle-check green}') : '',
      session.check.unchecked.length ? '### {circle-help orange} Not checked\n' + list(session.check.unchecked, '{circle-dashed orange}') : '',
    ].filter(Boolean).join('\n\n')} /></div> : null}
    <div className="flex flex-wrap gap-2">
      {running ? <button type="button" className={button} onClick={() => builds.stop(id)}>Stop</button> : null}
      {!running && session.status !== 'done' ? <button type="button" className={button} onClick={() => void builds.resume(id)}>Continue</button> : null}
      {!running && session.base && !session.repo && Object.keys(session.base).length ? <button type="button" className={button} onClick={() => builds.undo(id)}>{session.undone ? 'Put the change back' : 'Undo this change'}</button> : null}
      {!running && names.length ? <button type="button" className={button} aria-pressed={builds.picked() === id} onClick={() => builds.pick(id)}>{builds.picked() === id ? 'Your next message changes this version' : 'Change this version'}</button> : null}
      {names.length ? <button type="button" className={button} onClick={() => void downloadProject(session.request, names.map((path) => ({ path, content: files[path]! })))}>Download the files</button> : null}
      {!running && session.status === 'done' && !session.repo ? <button type="button" className={button} disabled={saved?.busy} onClick={() => void saveNew()}>Save to GitHub</button> : null}
      {!running && session.status === 'done' && changed.length ? <button type="button" className={button} disabled={saved?.busy} onClick={() => void save()}>Save to {session.repo!.name}</button> : null}
    </div>
    {saved ? <p>{saved.link ? <a href={saved.link} target="_blank" rel="noreferrer">{saved.note}</a> : saved.note}
      {saved.publish ? <> · <a href={saved.publish} target="_blank" rel="noreferrer">Then publish on Vercel</a></> : null}</p> : null}
    {needsSupabase && !project.url ? <p>This build saves data in Supabase. <Link href="/dashboard/integrations/">Connect your Supabase project</Link>, then run supabase.sql there.</p> : null}
  </section>;
}
