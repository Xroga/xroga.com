'use client';

import { withoutLongDashes } from '@/lib/longDashes';
import LiveTest from './LiveTest';
import { buildSummary } from '@/lib/browserBuilder/summary';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AppWindow, PanelRight, Redo2, Undo2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTerminalChat } from '@/context/TerminalChatContext';
import { panelBuild } from '@/lib/browserBuilder/panelBuild';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { withMemoryStorage } from '@/lib/isolatedPreview';
import { localName, sitePage } from '@/lib/browserBuilder/browserCheck';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { usesSupabase, withSupabase, type SupabasePublic } from '@/lib/browserBuilder/services';
import { builds, type BuildView } from '@/lib/browserBuilder/runner';
import { downloadPage } from '@/lib/projectZip';
import { ADDABLE, arrange, type Arrange } from '@/lib/browserBuilder/arrange';
import { FONTS, recolor, refont, themeColors } from '@/lib/browserBuilder/theme';
import { errorNote, pickedNote, readPointer, restyle, reword, withPointer, type Look, type Moved, type Picked } from '@/lib/browserBuilder/pointer';
// A build answers in the same presentation as every other Xroga answer: its text, icons, code blocks and badges.
import { MarkdownBlocks } from '@/components/native-openui/upstream/components/markdown';

// The renderer every chat answer uses. Loaded when first drawn: it brings its own styles and imports this file back.
const BuildThinking = dynamic(() => import('./BuildThinking'));
const BuildPlan = dynamic(() => import('./BuildPlan'));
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
const watchPreview = (listen: () => void) => { previewListeners.add(listen); return () => { previewListeners.delete(listen); }; };

/** One build inside the chat answer. It is run and checked in the reader's own browser (RFC-001). */
export function BrowserBuild({ id }: { id: string }) {
  const { session, running, problem } = useSyncExternalStore(builds.subscribe, () => builds.view(id), () => NONE);
  const [project, setProject] = useState<SupabasePublic>({});
  const frame = useRef<HTMLIFrameElement>(null);
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const [pointing, setPointing] = useState(false);
  const [part, setPart] = useState<Picked>();
  const { submit } = useTerminalChat();
  const [ask, setAsk] = useState('');
  const [raised, setRaised] = useState<string>();
  const [words, setWords] = useState('');
  const chosenLook = useRef(new Map<string, Look>());
  const rearrangeRef = useRef<(selector: string, change: Arrange) => void>(undefined);
  const [moved, setMoved] = useState<Moved>();
  /** The page of the site being looked at, and the link just pressed in it. */
  const [shown, setShown] = useState<string>();
  const [asked, setAsked] = useState<{ to: string }>();
  const previewOpen = useSyncExternalStore(watchPreview, () => openPreview === id, () => false);
  const chosen = useSyncExternalStore(watchPreview, () => (openPreview === id ? openFile : undefined), () => undefined);
  const closePreview = useCallback(() => showPreview(undefined), []);
  // Preview, files and changes open in the one side panel, never in a second panel over it.
  const openInPanel = useCallback((tab: 'preview' | 'changes') => {
    showPreview(undefined);
    panelBuild.set(id);
    const store = useProjectWorkspaceStore.getState();
    store.setActiveTab(tab);
    store.setWorkspaceOpen(true);
  }, [id]);
  // A build that finishes while the reader is watching opens its preview beside the chat.
  useEffect(() => {
    if (running) seenWorking.add(id);
    // On a phone or tablet the panel covers the chat, so it waits to be asked.
    else if (session?.status === 'done' && seenWorking.delete(id) && window.matchMedia('(min-width: 1024px)').matches) openInPanel('preview');
  }, [id, running, session?.status]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const got = readPointer(event.data, nonce);
      if (got?.picked) { setPart(got.picked); setWords(got.picked.text); setPointing(false); builds.pick(id, pickedNote(got.picked)); }
      if (got?.moved) { setMoved(got.moved); setPointing(false); }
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
  const program = useMemo(() => (session ? programDocument(files, 'preview') : undefined), [session, files]);
  // The side panel's Edit button opens this editor, already pointing, when the build is a page it can edit.
  const wantPoint = useRef(false);
  const editable = Boolean(preview && !program && !running && !session?.repo);
  useEffect(() => {
    const asked = (event: Event) => {
      if ((event as CustomEvent).detail !== id || !editable) return;
      event.preventDefault();
      wantPoint.current = true;
      useProjectWorkspaceStore.getState().setWorkspaceOpen(false);
      showPreview(id);
    };
    window.addEventListener('xroga:edit-build', asked);
    return () => window.removeEventListener('xroga:edit-build', asked);
  }, [id, editable]);
  // A part dragged onto another is moved there.
  useEffect(() => { if (moved) { rearrangeRef.current?.(moved.from, { do: 'drop', onto: moved.to, after: moved.after }); setMoved(undefined); } }, [moved]);
  // A new version of the page starts with nothing pointed at or raised.
  useEffect(() => { setPointing(false); setPart(undefined); setRaised(undefined); }, [preview]);
  // The side panel's Files, Code and Preview tabs show what was built. A connected project is left as it is.
  useEffect(() => {
    const store = useProjectWorkspaceStore.getState();
    const paths = Object.keys(files).sort();
    if (running || !paths.length || store.repo || store.activeProjectContext) return;
    const shownFiles = paths.map((path) => ({ path, content: files[path]!, flag: 'generated' as const }));
    const trail = paths.filter((path) => session?.base?.[path] !== files[path]).map((path) => {
      const before = session?.base?.[path] ?? '';
      const change = before ? lineChanges(before, files[path]!) : undefined;
      return { path, before, after: files[path]!, added: change?.added ?? files[path]!.replace(/\n$/, '').split('\n').length, removed: change?.removed ?? 0 };
    });
    // Files, Code, Preview, Changes, Terminal and Deploy all speak about this build. Code starts on its main file.
    const main = paths.find((path) => path === 'index.html') ?? paths[0]!;
    // The file being read stays open when the build's files change.
    const open = store.openFilePaths.filter((path) => files[path] !== undefined);
    useProjectWorkspaceStore.setState(open.length && store.openFilePath && files[store.openFilePath] !== undefined ? { openFilePaths: open } : { openFilePath: main, openFilePaths: [main] });
    useProjectWorkspaceStore.setState({ projectFiles: shownFiles, lastFileTrail: trail, lastChanges: trail.map((file) => `${file.before ? 'Edited' : 'Created'} ${file.path}`),
      terminalLog: session?.check ? ['$ xroga verify ' + main, ...session.check.checked.map((text) => '✓ ' + text), ...session.check.failures.map((text) => '✗ ' + text), ...session.check.unchecked.map((text) => '– ' + text),
        '', `${session.check.checked.length} passed, ${session.check.failures.length} failed, ${session.check.unchecked.length} not checked`] : [] });
    panelBuild.set(id);
  }, [files, running]);
  // Leaving this chat takes all of it away, so another chat never shows it.
  useEffect(() => () => {
    if (panelBuild.get() !== id) return;
    const store = useProjectWorkspaceStore.getState();
    if (!store.repo && !store.activeProjectContext) useProjectWorkspaceStore.setState({ projectFiles: [], lastFileTrail: [], lastChanges: [], terminalLog: [], openFilePath: null, openFilePaths: [] });
    panelBuild.set(undefined);
  }, [id]);
  if (!session) return <p>This build was made in another browser, so its files are not here.</p>;
  const page = shown && session.files[shown] !== undefined ? shown : 'index.html';
  const reworded = part && !session.repo && words.trim() !== part.text ? reword(session.files, page, part.text, words) : undefined;
  // Choices for the same part add up, so a new colour does not undo the size chosen before it.
  const paint = (more: Look) => {
    if (!part) return;
    const look = { ...chosenLook.current.get(part.selector), ...more };
    chosenLook.current.set(part.selector, look);
    const painted = restyle(session.files, shown && session.files[shown] !== undefined ? shown : page, part.selector, look);
    if (painted) { builds.edit(id, painted); builds.pick(id); }
  };
  const shownPage = shown && session.files[shown] !== undefined ? shown : page;
  const rearrange = (selector: string, change: Arrange) => {
    const next = arrange(session.files, shownPage, selector, change);
    if (next) { builds.edit(id, next); builds.pick(id); }
  };
  rearrangeRef.current = rearrange;
  // Only a part written in the page's own source can be moved; one drawn by a script is changed by asking.
  const movable = Boolean(part && !session.repo && arrange(session.files, shownPage, part.selector, { do: 'delete' }));
  const names = Object.keys(session.files).sort();
  const summary = buildSummary(session);

  const changed = session.repo ? names.filter((name) => session.base?.[name] !== session.files[name]) : [];
  return <section aria-live="polite" data-xroga-build="" className="xroga-native-openui" dir="auto" style={{ display: 'grid', gap: 14 }}>
    <BuildThinking session={session} running={running} />
    {running && session.status === 'checking' ? <LiveTest /> : null}
    <BuildPlan session={session} running={running} />
    {session.question ? <div className="iui-markdown"><MarkdownBlocks text={withoutLongDashes(/internal runtime error/i.test(session.question) ? '{triangle-alert orange} Something went wrong on Xroga’s side while it was working. Your files are saved. Send **continue** to carry on from them.' : session.question)} /></div> : null}
    {problem ? <p role="alert">{problem}</p> : null}
    {summary && !running ? <div className="iui-markdown"><MarkdownBlocks text={withoutLongDashes(summary)} /></div> : null}
    {previewOpen && (preview || program || chosen) ? <BuildPreviewPanel title={chosen ?? (program ? 'Preview' : page)} onClose={closePreview}>
      {chosen && session.files[chosen] !== undefined ? <BuildFileChange name={chosen} before={session.base?.[chosen]} now={session.files[chosen]!} /> : program ? <iframe key={program} title="The build running" sandbox="allow-scripts" src={RUN_FRAME}
        onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: program }, '*')} />
        : <iframe ref={frame} title="Preview of the build" sandbox="allow-scripts allow-forms allow-modals" srcDoc={preview} onLoad={() => { if (wantPoint.current) { wantPoint.current = false; point(true); } }} />}
      {!chosen && !program && !running ? <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={button} aria-pressed={pointing} onClick={() => point(!pointing)}>{pointing ? 'Click a part, or drag one onto another (press again to cancel)' : 'Point at a part to change'}</button>
        <button type="button" className={button} onClick={() => downloadPage(session.request, sitePage(files, shownPage) ?? '')}>Download as one page</button>
        <button type="button" className={button} onClick={() => frame.current?.contentWindow?.postMessage({ xrogaPrint: nonce }, '*')}>Save as PDF</button>
        {!part && !session.repo ? <span className="flex flex-wrap items-center gap-2">
          {themeColors(session.files).map((color) => <input key={color} type="color" defaultValue={color} aria-label={`Change the colour ${color} everywhere`} title={`Change ${color} everywhere`} onBlur={(event) => { const next = recolor(session.files, color, event.target.value); if (next) builds.edit(id, next); }} />)}
          <select aria-label="Font of the whole page" value="" onChange={(event) => { const next = refont(session.files, shownPage, event.target.value as keyof typeof FONTS); if (next) builds.edit(id, next); }} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }}>
            <option value="" disabled>Font</option>{Object.keys(FONTS).map((font) => <option key={font}>{font}</option>)}
          </select>
        </span> : null}
        {part && builds.picked() === id ? <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); const text = ask.trim(); if (!text) return; setAsk(''); void submit(text); }}>
          <span>Selected {part.text ? `“${part.text.slice(0, 60)}”` : `a ${part.tag}`}.</span>
          <input aria-label="Ask for a change to the selected part" placeholder="Ask for a change to this part" value={ask} onChange={(event) => setAsk(event.target.value)} className="min-w-48 flex-1 rounded-md border px-2 py-1" style={{ background: 'transparent' }} />
          <button type="submit" className={button} disabled={!ask.trim()}>Ask Xroga</button>
        </form> : null}
        {part && !session.repo && reword(session.files, page, part.text, 'x') ? <span className="flex flex-wrap items-center gap-2">
          <input aria-label="New words for the selected part" value={words} onChange={(event) => setWords(event.target.value)} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }} />
          <button type="button" className={button} disabled={!reworded} onClick={() => { if (reworded) { builds.edit(id, reworded); builds.pick(id); } }}>Change the words</button>
        </span> : null}
        {part && movable ? <span className="flex flex-wrap items-center gap-2">
          {(['up', 'down', 'copy', 'delete'] as const).map((what) => <button key={what} type="button" className={button} onClick={() => rearrange(part.selector, { do: what })}>{{ up: 'Move up', down: 'Move down', copy: 'Copy', delete: 'Delete' }[what]}</button>)}
          <select aria-label="Add after the selected part" value="" onChange={(event) => rearrange(part.selector, { do: 'add', what: event.target.value as keyof typeof ADDABLE })} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }}>
            <option value="" disabled>Add after it</option>{Object.keys(ADDABLE).map((what) => <option key={what}>{what}</option>)}
          </select>
        </span> : null}
        {part && part.selector.split(' > ').length > 2 ? <button type="button" className={button} onClick={() => setPart({ ...part, text: '', tag: 'block', selector: part.selector.split(' > ').slice(0, -1).join(' > ') })}>Select the block around it</button> : null}
        {part && !session.repo ? <span className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">Text colour<input type="color" onBlur={(event) => paint({ color: event.target.value })} /></label>
          <label className="flex items-center gap-1">Background<input type="color" onBlur={(event) => paint({ background: event.target.value })} /></label>
          <select aria-label="Text size of the selected part" defaultValue="" onChange={(event) => paint({ size: event.target.value })} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }}>
            <option value="" disabled>Text size</option>{['14px', '16px', '20px', '28px', '40px', '56px'].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
          {([['padding', 'Space inside'], ['margin', 'Space around'], ['corners', 'Rounded corners']] as const).map(([key, label]) => <select key={key} aria-label={`${label} of the selected part`} defaultValue="" onChange={(event) => paint({ [key]: event.target.value })} className="rounded-md border px-2 py-1" style={{ background: 'transparent' }}>
            <option value="" disabled>{label}</option>{['0px', '8px', '16px', '24px', '40px', '64px'].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>)}
        </span> : null}
      </div> : null}
    </BuildPreviewPanel> : null}
    {raised && !running ? <p role="alert">The preview raised: {raised}{' '}
      <button type="button" className={button} onClick={() => builds.pick(id, errorNote(raised))}>Fix with my next message</button></p> : null}
    {running ? null : <BuildFilesCard locked={session.locked} onLock={session.repo ? undefined : (name) => builds.lock(id, name)} names={session.repo ? changed : names} base={session.base} files={session.files} onOpen={(name) => (session.repo ? showPreview(id, name) : openInPanel('changes'))} actions={[
      { label: 'Open side panel', icon: PanelRight, run: () => openInPanel('changes') },
      session.base && !session.repo && Object.keys(session.base).length ? { label: session.undone ? 'Put the change back' : 'Undo this change', icon: session.undone ? Redo2 : Undo2, run: () => builds.undo(id) } : undefined,
      session.future?.length ? { label: 'Redo the change', icon: Redo2, run: () => builds.redo(id) } : undefined,
    ].filter((action) => action !== undefined)} />}
    {(preview || program) && !running ? <div className="xv-ready">
      <AppWindow aria-hidden="true" />
      <div><strong>{program ? 'Your program is ready' : 'Your preview is ready'}</strong><small>Runs beside the chat, right here in your browser.</small></div>
      {preview && !program && !session.repo ? <button type="button" data-quiet="true" onClick={() => showPreview(id)}>Point at a part</button> : null}
      <button type="button" onClick={() => (session.repo ? showPreview(id) : openInPanel('preview'))}>Open preview</button>
    </div> : null}
    {needsSupabase && !project.url ? <p>This build saves data in Supabase. <Link href="/dashboard/integrations/">Connect your Supabase project</Link>, then run supabase.sql there.</p> : null}
  </section>;
}
