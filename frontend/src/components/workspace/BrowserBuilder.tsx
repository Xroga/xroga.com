'use client';

import { shots } from '@/lib/browserBuilder/shots';
import { withoutLongDashes } from '@/lib/longDashes';
import LiveTest from './LiveTest';
import { buildSummary } from '@/lib/browserBuilder/summary';
import { buildNoteFor } from '@/lib/browserBuilder/buildNotes';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AppWindow, PanelRight, Redo2, Undo2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { buildWorking, panelBuild, previewWaits } from '@/lib/browserBuilder/panelBuild';
import { messageOf } from '@/lib/browserBuilder/places';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { needsEngineFrame, withMemoryStorage } from '@/lib/isolatedPreview';
import { localName, sitePage } from '@/lib/browserBuilder/browserCheck';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { usesSupabase, withSupabase, type SupabasePublic } from '@/lib/browserBuilder/services';
import { builds, type BuildView } from '@/lib/browserBuilder/runner';
import { downloadPage } from '@/lib/projectZip';
import { FONTS, recolor, refont, themeColors } from '@/lib/browserBuilder/theme';
import { errorNote, readPointer, withPointer } from '@/lib/browserBuilder/pointer';
// A build answers in the same presentation as every other Xroga answer: its text, icons, code blocks and badges.
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';
import { buildStamp } from '@/lib/workStamp';

// The renderer every chat answer uses. Loaded when first drawn: it brings its own styles and imports this file back.
const BuildThinking = dynamic(() => import('./BuildThinking'));
const BuildFileChange = dynamic(() => import('./BuildFileChange'));

const NONE: BuildView = { running: false };
const button = 'inline-flex min-h-9 items-center gap-2 rounded-lg border border-black/15 px-3 text-xs font-medium transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-white/20 dark:hover:bg-white/10';
const BuildPreviewPanel = dynamic(() => import('./BuildPreviewPanel').then((module) => module.BuildPreviewPanel));
const BuildFilesCard = dynamic(() => import('./BuildFilesCard'));
// Only one preview is open at a time, whichever build it belongs to.
let openPreview: string | undefined;
/** A file chosen in the files card; the panel shows its change instead of the page. */
let openFile: string | undefined;
const previewListeners = new Set<() => void>();
// The room beside the chat is made here, not by the message: narrowing the chat draws its messages again,
// so anything a message held, or undid when it left, would close the panel as it opened.
const showPreview = (id: string | undefined, file?: string) => {
  openPreview = id;
  openFile = file;
  if (id) document.body.dataset.buildPreview = 'open'; else delete document.body.dataset.buildPreview;
  previewListeners.forEach((listen) => listen());
};
/** Builds seen working in this tab, so the preview opens once when one of them finishes. */
const seenWorking = new Set<string>();
/** The code exists and can be opened, whether or not testing has finished. */
const canShow = (session?: { status: string; files: Record<string, string> }) =>
  Boolean(session && ['checking', 'repairing', 'done'].includes(session.status) && Object.keys(session.files).length);
const watchPreview = (listen: () => void) => { previewListeners.add(listen); return () => { previewListeners.delete(listen); }; };

/** One build inside the chat answer. It is run and checked in the reader's own browser (RFC-001). */
export function BrowserBuild({ id }: { id: string }) {
  const { session, running, problem } = useSyncExternalStore(builds.subscribe, () => builds.view(id), () => NONE);
  const [project, setProject] = useState<SupabasePublic>({});
  const frame = useRef<HTMLIFrameElement>(null);
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const pictures = useSyncExternalStore(shots.subscribe, () => shots.get(id), () => undefined);
  const [enlarged, setEnlarged] = useState<number>();
  const [raised, setRaised] = useState<string>();
  /** The page of the site being looked at, and the link just pressed in it. */
  const [shown, setShown] = useState<string>();
  const [asked, setAsked] = useState<{ to: string }>();
  const previewOpen = useSyncExternalStore(watchPreview, () => openPreview === id, () => false);
  const chosen = useSyncExternalStore(watchPreview, () => (openPreview === id ? openFile : undefined), () => undefined);
  const closePreview = useCallback(() => showPreview(undefined), []);
  // Preview, files and changes open in the one side panel, never in a second panel over it.
  const feedRef = useRef<(asked: boolean) => void>(() => undefined);
  const openInPanel = useCallback((tab: 'preview' | 'changes') => {
    showPreview(undefined);
    feedRef.current(true);
    panelBuild.set(id);
    const store = useProjectWorkspaceStore.getState();
    store.setActiveTab(tab);
    store.setWorkspaceOpen(true);
  }, [id]);
  // The preview opens beside the chat as soon as the code is written, once, while testing carries on.
  const opened = useRef(false);
  useEffect(() => {
    if (running) seenWorking.add(id);
    // On a phone or tablet the panel covers the chat, so it waits to be asked.
    if (!opened.current && canShow(session) && seenWorking.has(id) && window.matchMedia('(min-width: 1024px)').matches) {
      opened.current = true;
      openInPanel('preview');
    }
  }, [id, running, session?.status]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const got = readPointer(event.data, nonce);
      if (got?.error && !builds.heal(id, got.error)) setRaised(got.error);
      if (got?.go) setAsked({ to: got.go });
      if (got?.image) { const a = document.createElement('a'); a.href = got.image; a.download = 'page.png'; document.body.append(a); a.click(); a.remove(); }
      if (got?.imageFailed) setRaised('The page could not be drawn as a picture. Use Save as PDF instead.');
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, [id, nonce]);
  const needsSupabase = Boolean(session && usesSupabase(session.files));
  useEffect(() => {
    if (needsSupabase) void apiFetch<SupabasePublic>('/api/browser-builder/supabase').then(setProject).catch(() => undefined);
  }, [needsSupabase]);
  const files = useMemo(() => withSupabase(session?.files ?? {}, project), [session, project]);
  const preview = useMemo(() => {
    const page = session && (sitePage(files, shown && files[shown] !== undefined ? shown : undefined, true));
    return page ? withPointer(withMemoryStorage(page, id), nonce) : '';
  }, [session, files, shown, nonce]);
  useEffect(() => {
    const name = asked && localName(asked.to, shown && files[shown] !== undefined ? shown : 'index.html');
    const found = name === undefined ? undefined : [name, `${name}.html`].find((file) => /\.html?$/i.test(file) && files[file] !== undefined);
    if (found) setShown(found);
    if (asked) setAsked(undefined);
  }, [asked, shown, files]);
  const program = useMemo(() => (session ? programDocument(files, 'preview') : undefined), [session, files]);
  // A new version of the page starts with nothing raised.
  useEffect(() => { setRaised(undefined); }, [preview]);
  // The side panel's Files, Code and Preview tabs show what was built. A connected project is left as it is.
  // `asked` is true when the reader pressed Open preview: they chose this build, so an open project does not hold it back.
  const feedPanel = (asked: boolean) => {
    const store = useProjectWorkspaceStore.getState();
    const paths = Object.keys(files).sort();
    if ((running && !canShow(session)) || !paths.length || store.repo || (store.activeProjectContext && !asked)) return;
    const shownFiles = paths.map((path) => ({ path, content: files[path]!, flag: 'generated' as const }));
    const trail = paths.filter((path) => session?.base?.[path] !== files[path]).map((path) => {
      const before = session?.base?.[path] ?? '';
      const change = before ? lineChanges(before, files[path]!) : undefined;
      return { path, before, after: files[path]!, added: change?.added ?? files[path]!.replace(/\n$/, '').split('\n').length, removed: change?.removed ?? 0 };
    });
    for (const path of session?.removed ?? []) if (session?.base?.[path] !== undefined && files[path] === undefined) trail.push({ path, before: session.base[path]!, after: '', added: 0, removed: session.base[path]!.replace(/\n$/, '').split('\n').length });
    // Files, Code, Preview, Changes, Terminal and Deploy all speak about this build. Code starts on its main file.
    const main = paths.find((path) => path === 'index.html') ?? paths[0]!;
    // The file being read stays open when the build's files change.
    const open = store.openFilePaths.filter((path) => files[path] !== undefined);
    useProjectWorkspaceStore.setState(open.length && store.openFilePath && files[store.openFilePath] !== undefined ? { openFilePaths: open } : { openFilePath: main, openFilePaths: [main] });
    useProjectWorkspaceStore.setState({ projectFiles: shownFiles, lastFileTrail: trail, lastChanges: trail.map((file) => `${files[file.path] === undefined ? 'Removed' : file.before ? 'Edited' : 'Created'} ${file.path}`),
      terminalLog: session?.check ? ['$ xroga verify ' + main, ...session.check.checked.map((text) => '✓ ' + text), ...session.check.failures.map((text) => '✗ ' + text), ...session.check.unchecked.map((text) => '– ' + text),
        '', `${session.check.checked.length} passed, ${session.check.failures.length} failed, ${session.check.unchecked.length} not checked`] : [] });
    previewWaits.set(!canShow(session));
    buildWorking.set(running);
    panelBuild.set(id);
  };
  feedRef.current = feedPanel;
  useEffect(() => { feedRef.current(false); }, [files, running, session?.status]);
  // Leaving this chat takes all of it away, so another chat never shows it.
  useEffect(() => () => {
    if (panelBuild.get() !== id) return;
    const store = useProjectWorkspaceStore.getState();
    if (!store.repo && !store.activeProjectContext) useProjectWorkspaceStore.setState({ projectFiles: [], lastFileTrail: [], lastChanges: [], terminalLog: [], openFilePath: null, openFilePaths: [] });
    previewWaits.set(false);
    buildWorking.set(false);
    panelBuild.set(undefined);
  }, [id]);
  if (!session) {
    const note = buildNoteFor(id);
    return <section data-xroga-build="" className="xroga-native-openui" dir="auto" style={{ display: 'grid', gap: 14 }}>
      <p>This build was made on another device, and its files stay there or in the place it was saved to (GitHub, GitLab or your host).{note ? ' What it said:' : ''}</p>
      {note ? <div className="iui-markdown"><MarkdownBlocks text={withoutLongDashes(note)} /></div> : null}
    </section>;
  }
  const page = shown && session.files[shown] !== undefined ? shown : 'index.html';
  const names = Object.keys(session.files).sort();
  const summary = buildSummary(session);

  // Only a build that passed its check is offered to be opened; until then there is nothing finished to show.
  const ready = session.status === 'done' && !running;
  // A build that was stopped or left waiting still wrote a page: it can be opened, and says it is unfinished.
  const openable = !running && ['done', 'cancelled', 'needs_reader'].includes(session.status);
  const changed = session.repo || session.upload ? names.filter((name) => session.base?.[name] !== session.files[name]) : [];
  return <section aria-live="polite" data-xroga-build="" className="xroga-native-openui" dir="auto" style={{ display: 'grid', gap: 14 }}>
    <BuildThinking session={session} running={running} />
    {running && session.status === 'checking' ? <LiveTest /> : null}
    {session.question ? <div className="iui-markdown"><MarkdownBlocks text={withoutLongDashes(/internal runtime error/i.test(session.question) ? '{triangle-alert orange} Something went wrong on Xroga’s side while it was working. Your files are saved. Send **continue** to carry on from them.' : session.question)} /></div> : null}
    {problem ? <p role="alert">{problem}</p> : null}
    {session.status === 'cancelled' && !running ? <p role="status">You stopped this build. Say “continue” to carry on from here.</p> : null}
    {summary && !running ? <div className="iui-markdown"><MarkdownBlocks text={withoutLongDashes(summary)} /></div> : null}
    {!running && buildStamp(session) ? <p className="m-0 text-xs text-[var(--text-secondary)]">{buildStamp(session)}</p> : null}
    {previewOpen && (chosen || (openable && (preview || program))) ? <BuildPreviewPanel title={chosen ?? (program ? 'Preview' : page)} onClose={closePreview}>
      {chosen && session.files[chosen] !== undefined ? <BuildFileChange name={chosen} before={session.base?.[chosen]} now={session.files[chosen]!} /> : program ? <iframe key={program} allow="clipboard-write" title="The build running" sandbox="allow-scripts" src={RUN_FRAME}
        onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: program }, '*')} />
        : needsEngineFrame(preview)
          ? <iframe key={`engine-${nonce}-${preview.length}`} ref={frame} allow="clipboard-write" title="Preview of the build" sandbox="allow-scripts allow-forms allow-modals" src={RUN_FRAME}
            onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: preview }, '*')} />
          : <iframe ref={frame} allow="clipboard-write" title="Preview of the build" sandbox="allow-scripts allow-forms allow-modals" srcDoc={preview} />}
      {!chosen && !program && !running ? <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={button} onClick={() => downloadPage(session.request, sitePage(files, page) ?? '')}>Download as one page</button>
        <button type="button" className={button} onClick={() => frame.current?.contentWindow?.postMessage({ xrogaPrint: nonce }, '*')}>Save as PDF</button>
        <button type="button" className={button} onClick={() => frame.current?.contentWindow?.postMessage({ xrogaImage: nonce }, '*')}>Save as image</button>
      </div> : null}
    </BuildPreviewPanel> : null}
    {pictures?.length ? <figure className="m-0 flex flex-col gap-1">
      {/* The one the person picked, or else the newest, large; the others small under it. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture made on this device, held as data */}
      <img src={(pictures[enlarged ?? -1] ?? pictures.at(-1)!).picture} alt={`The build ${(pictures[enlarged ?? -1] ?? pictures.at(-1)!).label.toLowerCase()}`} className="max-h-96 w-auto max-w-full self-start rounded-lg border border-[var(--border)]" />
      <figcaption className="text-xs text-[var(--text-secondary)]">Test screenshot: {(pictures[enlarged ?? -1] ?? pictures.at(-1)!).label.toLowerCase()}</figcaption>
      {pictures.length > 1 ? <div className="flex flex-wrap gap-2">
        {pictures.map((shot, index) => <button key={index} type="button" onClick={() => setEnlarged(index)} aria-pressed={index === (enlarged ?? pictures.length - 1)} aria-label={`Test screenshot ${index + 1}: ${shot.label}`} className="rounded border border-[var(--border)] p-0 aria-pressed:border-[var(--text-secondary)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture made on this device, held as data */}
          <img src={shot.picture} alt="" className="h-14 w-auto rounded" />
        </button>)}
      </div> : null}
    </figure> : null}
    {raised && !running ? <p role="alert">The preview raised: {messageOf(raised)}{' '}
      <button type="button" className={button} onClick={() => builds.pick(id, errorNote(raised))}>Fix with my next message</button>
      {/* The version before this change is kept, so a page that breaks can go straight back to the one that worked. */}
      {session.base && !session.repo && !session.undone && Object.keys(session.base).length ? <>{' '}<button type="button" className={button} onClick={() => builds.undo(id)}>Go back to the version that worked</button></> : null}</p> : null}
    {running ? null : <BuildFilesCard locked={session.locked} onLock={session.repo ? undefined : (name) => builds.lock(id, name)} names={session.repo || session.upload ? changed : names} base={session.base} files={session.files} onOpen={(name) => (session.repo ? showPreview(id, name) : openInPanel('changes'))} actions={[
      { label: 'Open side panel', icon: PanelRight, run: () => openInPanel('changes') },
      session.base && !session.repo && Object.keys(session.base).length ? { label: session.undone ? 'Put the change back' : 'Undo this change', icon: session.undone ? Redo2 : Undo2, run: () => builds.undo(id) } : undefined,
      session.future?.length ? { label: 'Redo the change', icon: Redo2, run: () => builds.redo(id) } : undefined,
    ].filter((action) => action !== undefined)} />}
    {(preview || program) && openable ? <div className="xv-ready">
      <AppWindow aria-hidden="true" />
      <div><strong>{!ready ? 'Open what was written so far' : program ? 'Your program is ready' : 'Your preview is ready'}</strong><small>{ready ? 'Runs beside the chat, right here in your browser.' : 'This build is not finished, so parts of it may not work yet.'}</small></div>
      <button type="button" onClick={() => (session.repo ? showPreview(id) : openInPanel('preview'))}>Open preview</button>
    </div> : null}
    {needsSupabase && !project.url ? <p>This build saves data in Supabase. <Link href="/dashboard/integrations/">Connect your Supabase project</Link>, then run supabase.sql there.</p> : null}
  </section>;
}
