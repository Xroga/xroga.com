'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Download,
  ChevronRight,
  Code2,
  ExternalLink,
  Eye,
  FileCode2,
  FilePlus,
  FolderTree,
  GitBranch,
  GitPullRequest,
  Loader2,
  FileImage,
  Printer,
  Rocket,
  Smartphone,
  Tablet,
  Monitor,
  Search,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  useProjectWorkspaceStore,
  type DevWorkspaceTab,
  type ProjectFileEntry,
} from '@/store/useProjectWorkspaceStore';
import {
  useRuntimePreviewHydration,
} from '@/hooks/useRuntimePreviewHydration';
import { buildInlinePreviewDocument } from '@/lib/landingPreview';
import { PREVIEW_FRAME_SANDBOX, needsEngineFrame, withMemoryStorage } from '@/lib/isolatedPreview';
import { downloadProject } from '@/lib/projectZip';
import { staticPreview } from '@/lib/localBuild';
import { savedPicture, withSaver } from '@/lib/browserBuilder/picker';
import { readPointer, withWatch } from '@/lib/browserBuilder/pointer';
import { builds } from '@/lib/browserBuilder/runner';
import { CopyIcon } from '@/components/icons/animated/CopyIcon';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/hooks/useHydrated';
import { AnimatedIcon } from '@/components/icons/animated/AnimatedIcon';
import { ExpandIcon } from '@/components/icons/animated/ExpandIcon';
import { MinimizeIcon } from '@/components/icons/animated/MinimizeIcon';
import { useLiveBuildStore } from '@/store/useLiveBuildStore';
import { ExistingSourcePanel } from '@/components/existing-source/ExistingSourcePanel';
import { EXISTING_SOURCE_ENABLED } from '@/lib/existingSourceApi';
import { LiveBuildTimeline } from './LiveBuildTimeline';
import { RuntimePreviewControls } from './RuntimePreviewControls';
import {
  ProjectDeliveryPanel,
} from './ProjectDeliveryPanel';
import BuildDelivery from '@/components/workspace/BuildDelivery';
import DiffView, { asAdded } from '@/components/code/DiffView';
import codeStyles from '@/components/code/code.module.css';
import { lineChanges } from '@/lib/browserBuilder/lineChanges';
import { buildWorking, panelBuild, previewWaits } from '@/lib/browserBuilder/panelBuild';
import ComputerTerminal from './ComputerTerminal';
import { BuildCodeSave, editBuild } from './BuildCodeSave';
import { ArrangeSections, editableSections } from './ArrangeSections';
import { PreviewProblem } from './PreviewProblem';
import { programDocument } from '@/lib/browserBuilder/programs';
import { RUN_FRAME } from '@/lib/runPreview';
import { BuilderProjectPanel } from './BuilderProjectPanel';
import { BUILDER_ENABLED, builderApi } from '@/lib/builderApi';
import { useBuilderProjectStore } from '@/store/useBuilderProjectStore';
const TABS: Array<{ id: DevWorkspaceTab; label: string; Icon: typeof FolderTree }> = [
  { id: 'preview', label: 'Preview', Icon: Eye },
  { id: 'code', label: 'Code', Icon: Code2 },
  { id: 'changes', label: 'Changes', Icon: GitBranch },
  { id: 'terminal', label: 'Terminal', Icon: TerminalIcon },
  // an existing repository or ZIP, edited by Xroga in isolation; absent until Batch 3 is authorised for release
  ...(EXISTING_SOURCE_ENABLED ? [{ id: 'existing' as const, label: 'Existing project', Icon: GitPullRequest }] : []),
];
/** Tells the panel which messages come from the watch placed in the shown page. */
const WATCH_ID = Math.random().toString(36).slice(2);

const PROJECT_TAB: { id: DevWorkspaceTab; label: string; Icon: typeof FolderTree } = { id: 'project', label: 'Project', Icon: Eye };

function buildTree(files: ProjectFileEntry[]): Record<string, ProjectFileEntry[]> {
  const root: Record<string, ProjectFileEntry[]> = { '': [] };
  for (const f of files) {
    const parts = f.path.split('/');
    if (parts.length === 1) {
      root[''] = [...(root[''] || []), f];
      continue;
    }
    const dir = parts.slice(0, -1).join('/');
    root[dir] = [...(root[dir] || []), f];
  }
  return root;
}

function PreviewPane({
  viewport,
  nonce = 0,
}: {
  viewport:
    | 'mobile'
    | 'tablet'
    | 'desktop';

  nonce?:
    number;
}) {
  const html =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.html,
    );

  const css =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.css,
    );

  const js =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.js,
    );

  const deployUrl =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.deployUrl,
    );

  const lastUpdateAt =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.lastUpdateAt,
    );

  const runtimePreview =
    useLiveBuildStore(
      (
        state,
      ) =>
        state.preview,
    );

  const repo =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.repo,
    );

  const projectFiles =
    useProjectWorkspaceStore(
      (
        s,
      ) =>
        s.projectFiles,
    );

  const sandboxDoc =
    useMemo(
      () =>
        html?.trim()
          ? buildInlinePreviewDocument(
              html,
              css,
              js,
            )
          : repo ? '' : staticPreview(projectFiles),

      [
        html,
        css,
        js,
        repo,
        projectFiles,
      ],
    );

  const width =
    viewport ===
      'mobile'
      ? 'max-w-[390px]'
      : viewport ===
          'tablet'
        ? 'max-w-[768px]'
        : 'max-w-none';

  const runtimeUrl =
    runtimePreview
      ?.status ===
        'ready'
      ? runtimePreview
          .url
      : null;

  const stage = useRef<HTMLDivElement>(null);

  // A React or Python build runs in the same sealed frame as it does in the chat.
  const program = useMemo(
    () => (html?.trim() || repo ? undefined : programDocument(Object.fromEntries(projectFiles.map((file) => [file.path, file.content])), 'preview')),
    [html, repo, projectFiles],
  );
  const unfinished = useSyncExternalStore(previewWaits.subscribe, previewWaits.get, () => false);
  if (!runtimeUrl && unfinished && !repo) {
    return <div className="xv-preview-empty"><p>The preview appears here once the build works.</p></div>;
  }
  if (!runtimeUrl && program) {
    return (
      <div ref={stage} className={cn('relative mx-auto h-full w-full bg-white', width)}>
        <PreviewProblem key={`problem:${nonce}:${program}`} />
        <iframe allow="clipboard-write" key={`${nonce}:${program}`} title="The build running" sandbox="allow-scripts" src={RUN_FRAME} className="h-full w-full border-0"
          onLoad={(event) => { event.currentTarget.contentWindow?.postMessage({ xrogaRun: withSaver(program) }, '*') }} />
      </div>
    );
  }

  if (
    !runtimeUrl &&
    runtimePreview &&
    runtimePreview.status ===
      'ready' &&
    !sandboxDoc
  ) {
    return (
      <div className="xv-preview-empty">
        <p className="font-semibold">
          {runtimePreview.kind} Preview ready
        </p>

        <p>
          {runtimePreview.message}
        </p>
      </div>
    );
  }

  if (
    !runtimeUrl &&
    !sandboxDoc &&
    !deployUrl
  ) {
    return (
      <div className="xv-preview-empty">
        <p>
          {runtimePreview
            ?.status ===
            'starting'
            ? 'Starting the Xroga runtime Preview…'
            : runtimePreview
                ?.status ===
                'failed'
              ? runtimePreview.message
              : 'No Preview yet — submit a build prompt to generate the product.'}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={stage}
      className={cn(
        'mx-auto h-full w-full bg-white',
        width,
      )}
    >
      {runtimeUrl ? (
        <iframe
          key={`runtime-${runtimeUrl}-${runtimePreview?.updatedAt ?? ''}-${nonce}`}
          title="Xroga runtime Preview"
          src={runtimeUrl}
          allow="clipboard-write"
          className="h-full w-full min-h-[320px] border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        />
      ) : sandboxDoc && needsEngineFrame(sandboxDoc) ? (
        <iframe
          key={`engine-${lastUpdateAt ?? 'preview'}-${nonce}`}
          title="Sandbox preview"
          src={RUN_FRAME}
          onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ xrogaRun: withWatch(withSaver(withMemoryStorage(sandboxDoc)), WATCH_ID) }, '*')}
          allow="clipboard-write"
          className="h-full w-full min-h-[320px] border-0"
          sandbox={PREVIEW_FRAME_SANDBOX}
        />
      ) : sandboxDoc ? (
        <iframe
          key={`${lastUpdateAt ?? 'preview'}-${nonce}`}
          title="Sandbox preview"
          srcDoc={withWatch(withSaver(withMemoryStorage(sandboxDoc)), WATCH_ID)}
          allow="clipboard-write"
          className="h-full w-full min-h-[320px] border-0"
          sandbox={PREVIEW_FRAME_SANDBOX}
        />
      ) : (
        <iframe
          key={`deploy-${deployUrl}-${nonce}`}
          title="Deployed product"
          src={deployUrl!}
          allow="clipboard-write"
          className="h-full w-full min-h-[320px] border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        />
      )}
    </div>
  );
}

export function DevWorkspacePanel({
  className,
  flush = false,
}: {
  className?: string;
  /**
   * Render as an internal pane of the workspace shell rather than as a card.
   *
   * The shell already draws one border and one radius around everything; a panel that
   * keeps its own is the "second floating card" this exists to stop being. In flush
   * mode the panel is divided from the terminal by a hairline and a little depth, and
   * nothing else.
   */
  flush?: boolean;
}) {
  useRuntimePreviewHydration();
  const hydrated = useHydrated();
  const workspaceOpenRaw = useProjectWorkspaceStore((s) => s.workspaceOpen);
  const workspaceOpen = hydrated && workspaceOpenRaw;
  const setWorkspaceOpen = useProjectWorkspaceStore((s) => s.setWorkspaceOpen);
  const activeTab = useProjectWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useProjectWorkspaceStore((s) => s.setActiveTab);
  const builderProjectId = useBuilderProjectStore((s) => s.projectId);
  const setBuilderProjectId = useBuilderProjectStore((s) => s.setProjectId);
  const boundConversation = useBuilderProjectStore((s) => s.conversationId);
  // With no chat bound yet (another device, cleared storage, another tab) the most recent project is restored from the server.
  // Once a chat is bound, its project is the one the chat is building: a new chat has none, and must not inherit another chat's.
  useEffect(() => {
    if (!BUILDER_ENABLED || builderProjectId || boundConversation) return;
    let live = true;
    builderApi.list().then(({ projects }) => { if (live && projects.length > 0) setBuilderProjectId(projects[0].id); }).catch(() => undefined);
    return () => { live = false; };
  }, [builderProjectId, boundConversation, setBuilderProjectId]);
  const tabs = BUILDER_ENABLED && builderProjectId ? [PROJECT_TAB, ...TABS] : TABS;
  const projectFiles = useProjectWorkspaceStore((s) => s.projectFiles);
  const openFilePath = useProjectWorkspaceStore((s) => s.openFilePath);
  const openFilePaths = useProjectWorkspaceStore((s) => s.openFilePaths);
  const setOpenFilePath = useProjectWorkspaceStore((s) => s.setOpenFilePath);
  const closeFileTab = useProjectWorkspaceStore((s) => s.closeFileTab);
  const upsertFile = useProjectWorkspaceStore((s) => s.upsertFile);
  const deleteFile = useProjectWorkspaceStore((s) => s.deleteFile);
  const buildId = useSyncExternalStore(panelBuild.subscribe, panelBuild.get, () => undefined);
  // Only a build that passed its check can have its sections rearranged.
  const unfinished = useSyncExternalStore(previewWaits.subscribe, previewWaits.get, () => false);
  const working = useSyncExternalStore(buildWorking.subscribe, buildWorking.get, () => false);
  const arrangeable = buildId && !unfinished && !working ? editableSections(projectFiles) : undefined;
  const lastFileTrail = useProjectWorkspaceStore((s) => s.lastFileTrail);
  const terminalLog = useProjectWorkspaceStore((s) => s.terminalLog);
  const deployUrl = useProjectWorkspaceStore((s) => s.deployUrl);
  const status = useProjectWorkspaceStore((s) => s.status);
  const projectName = useProjectWorkspaceStore((s) => s.projectName);
  const lastChanges = useProjectWorkspaceStore((s) => s.lastChanges);

  const [query, setQuery] = useState('');
  const [viewport, setViewport] = useState<'mobile' | 'tablet' | 'desktop'>('desktop');
  const [expanded, setExpanded] = useState(false);
  // Save the preview as a PDF or as one picture; the page itself draws the picture and sends it back.
  const [saveNote, setSaveNote] = useState('');
  const previewFrame = () => document.querySelector<HTMLIFrameElement>('iframe[title="Sandbox preview"]')?.contentWindow ?? null;
  const askPreview = (message: object) => {
    const frame = previewFrame();
    if (frame) { setSaveNote(''); frame.postMessage(message, '*'); } else setSaveNote('Only a page preview can be saved this way. Download the project as a ZIP instead.');
  };
  // An error or failed request the shown page meets goes back to the builder once, so the person is never left with a broken page.
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (!buildId || !event.source || event.source !== previewFrame()) return;
      const got = readPointer(event.data, WATCH_ID);
      if (got?.error) builds.heal(buildId, got.error);
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, [buildId]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      if (!event.source || event.source !== previewFrame()) return;
      const got = savedPicture(event.data);
      if (!got) return;
      if (got.image) {
        const link = document.createElement('a');
        link.href = got.image;
        link.download = `${(projectName || 'page').replace(/[^\w.-]+/g, '-').slice(0, 60)}.png`;
        link.click();
        setSaveNote('');
      } else setSaveNote('The page could not be drawn as a picture. Use Save as PDF instead.');
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  });
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [logFullscreen, setLogFullscreen] = useState(false);
  /* Bumping this remounts the iframe. A preview of a static srcDoc has no reload of
     its own, so without it the only way to re-run a broken script was a page refresh. */
  const [previewNonce, setPreviewNonce] = useState(0);

  const activeFile = projectFiles.find((f) => f.path === openFilePath) || null;
  const tree = useMemo(() => buildTree(projectFiles), [projectFiles]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projectFiles;
    return projectFiles.filter(
      (f) => f.path.toLowerCase().includes(q) || f.content.toLowerCase().includes(q)
    );
  }, [projectFiles, query]);

  /* The class the shell reads to stand down while the preview owns the screen. Set on
     `body` rather than passed down, because the composer and the sidebar are not
     descendants of this panel — they are siblings several levels up, mounted by the
     app shell. Cleared on unmount too: closing the workspace while expanded would
     otherwise leave the chrome hidden with nothing on screen to restore it. */
  useEffect(() => {
    /*
     * `expanded && workspaceOpen`, not `expanded` alone.
     *
     * Closing the panel does not unmount this component — it renders `null` a few
     * lines below while staying mounted with `expanded` still true. The flag
     * therefore survived the panel it described, and the sidebar and the composer
     * stayed hidden with nothing on screen explaining why, until a reload cleared
     * it. That is the reported bug: full preview, exit, close the panel, and the
     * workspace comes back empty.
     */
    document.body.classList.toggle('xv-workspace-expanded-active', expanded && workspaceOpen);
    return () => document.body.classList.remove('xv-workspace-expanded-active');
  }, [expanded, workspaceOpen]);

  // And the state itself is reset, so reopening the panel does not come back
  // expanded from a session the reader has already left.
  useEffect(() => {
    if (!workspaceOpen) setExpanded(false);
  }, [workspaceOpen]);

  const remove = (path: string) => {
    if (!window.confirm(`Delete ${path}?`)) return;
    if (!editBuild((files) => Object.fromEntries(Object.entries(files).filter(([name]) => name !== path)))) deleteFile(path);
  };

  // Closed renders nothing. Opening is `WorkspaceLauncher`'s job, which sits in the
  // flow above the terminal — this used to be a pill fixed to the middle of the
  // viewport's right edge, floating over whatever the user was reading.
  if (!workspaceOpen) return null;

  return (
    <aside
      className={cn(
        'xv-dev-workspace flex flex-col overflow-hidden',
        flush && !expanded
          ? 'xv-workspace-panel min-h-0'
          : !expanded &&
            'border border-[var(--card-border)]/60 bg-[var(--card)]/80 backdrop-blur-md rounded-xl min-h-[360px]',
        // Expanded owns the viewport. It used to be `inset-3` under a `z-[180]` that the
        // composer's own layer sat above, so "full screen" showed the panel inset inside
        // the shell with the chatbar and sidebar still in view.
        expanded && 'xv-workspace-expanded fixed inset-0 z-[260] min-h-0',
        className
      )}
    >
      <header className="xv-ws-tabs">
        <nav className="xv-ws-tabs__scroller" aria-label="Project edit views">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={cn('xv-ws-tab', (activeTab === 'files' ? 'code' : activeTab) === id && 'is-active')}
              aria-current={(activeTab === 'files' ? 'code' : activeTab) === id ? 'page' : undefined}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>
        <div className="xv-ws-tabs__actions">
          {projectFiles.length ? (
            <button type="button" onClick={() => setActiveTab('deploy')} className={cn('xv-ws-publish', activeTab === 'deploy' && 'is-active')}>
              <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
              Publish
            </button>
          ) : null}
          {projectFiles.length && activeTab === 'preview' ? (
            <>
              <button type="button" onClick={() => askPreview({ xrogaPrint: 1 })} className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Save preview as PDF" title="Save as PDF">
                <Printer className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => askPreview({ xrogaImage: 1 })} className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)]" aria-label="Save preview as image" title="Save as image">
                <FileImage className="h-3.5 w-3.5" />
              </button>
            </>
          ) : null}
          {projectFiles.length ? (
            <button
              type="button"
              onClick={() => void downloadProject(projectName || 'project', projectFiles)}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)]"
              aria-label="Download project as ZIP"
              title="Download project (ZIP)"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)]"
            aria-label={expanded ? 'Exit full screen' : 'Full screen workspace'}
          >
            {expanded ? <AnimatedIcon icon={MinimizeIcon} size={14} /> : <AnimatedIcon icon={ExpandIcon} size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceOpen(false)}
            className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)]"
            aria-label="Close workspace"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>
      {saveNote ? <p role="alert" className="px-3 py-1 text-xs text-[var(--muted)]">{saveNote}</p> : null}

      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'project' && builderProjectId ? (
          <BuilderProjectPanel projectId={builderProjectId} onOpenPreview={() => setActiveTab('preview')} />
        ) : null}
        {activeTab === 'files' || activeTab === 'code' ? (
          <div className="xv-code-split">
          <div className="xv-code-tree">
            <div className="flex items-center gap-2 px-2 py-1.5 border-b border-[var(--card-border)]/40">
              <Search className="h-3.5 w-3.5 text-[var(--muted)] shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search files…"
                className="flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="button"
                className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                title="New file"
                aria-label="New file"
                onClick={() => {
                  const name = window.prompt('Name of the new file, for example about.html')?.trim().replace(/^\/+/, '');
                  if (!name || projectFiles.some((file) => file.path === name)) return;
                  if (!editBuild((files) => ({ ...files, [name]: '' }))) upsertFile(name, '', 'generated');
                  setOpenFilePath(name);
                  setActiveTab('code');
                }}
              >
                <FilePlus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5 font-mono text-[11px]">
              {filtered.length === 0 ? (
                <div className="xv-ws-empty-state">
                  {status === 'updating' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FolderTree aria-hidden="true" />}
                  <strong>{status === 'updating' ? 'Preparing project files…' : 'No project files yet'}</strong>
                  <span>Describe what to build in the chatbar below.</span>
                </div>
              ) : (
                filtered.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    title={f.path}
                    onClick={() => { setOpenFilePath(f.path); setActiveTab('code'); }}
                    className={cn(
                      'w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[var(--foreground)]/5',
                      openFilePath === f.path && 'bg-[var(--accent)]/10 text-[var(--accent)]'
                    )}
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#7ea6f2]" />
                    <span className="truncate flex-1">{f.path}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(f.path);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.stopPropagation();
                          remove(f.path);
                        }
                      }}
                      className="xv-file-delete p-0.5 text-[var(--muted)] hover:text-rose-500"
                      aria-label={`Delete ${f.path}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </span>
                  </button>
                ))
              )}
              {Object.keys(tree).length === 0 ? null : null}
            </div>
          </div>
          <div className="flex min-w-0 min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-1 border-b border-[var(--card-border)]/40 px-1 overflow-x-auto">
              {openFilePaths.map((p) => (
                <div
                  key={p}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-t-md px-2 py-1.5 text-[11px] font-mono',
                    openFilePath === p
                      ? 'bg-[var(--background)] text-[var(--foreground)]'
                      : 'text-[var(--muted)]'
                  )}
                >
                  <button type="button" onClick={() => setOpenFilePath(p)} className="truncate max-w-[140px]">
                    {p.split('/').pop()}
                  </button>
                  <button type="button" onClick={() => closeFileTab(p)} aria-label={`Close ${p}`}>
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            {activeFile ? (
              <>
              <BuildCodeSave path={activeFile.path} content={activeFile.content} />
              <textarea
                key={activeFile.path}
                value={activeFile.content}
                onChange={(e) => upsertFile(activeFile.path, e.target.value, 'modified')}
                spellCheck={false}
                className={codeStyles.editor}
                aria-label={`Code of ${activeFile.path}`}
              />
              </>
            ) : (
              <div className="xv-ws-empty-state">
                <FileCode2 aria-hidden="true" />
                <strong>Select a project file</strong>
                <span>Pick a file on the left, or describe the next change in the chat.</span>
              </div>
            )}
          </div>
          </div>
        ) : null}

        {activeTab === 'changes' ? (
          <div className="h-full overflow-y-auto p-3 space-y-3 font-mono text-[11px]">
            {lastFileTrail.length === 0 ? (
              <p className="text-[var(--muted)] text-center py-8">Nothing has changed yet. Changes appear here as a build writes them.</p>
            ) : (
              lastFileTrail.map((f) => (
                <DiffView key={f.path} name={f.path} added={f.added} removed={f.removed} folded={lastFileTrail.length > 1}
                  lines={f.before ? lineChanges(f.before, f.after || '').lines : asAdded(f.after || '')} />
              ))
            )}
          </div>
        ) : null}

        {activeTab === 'terminal' ? (
  <div
    className={cn(
      'h-full flex flex-col min-h-0',
      logFullscreen &&
        'fixed inset-3 z-[190] rounded-2xl overflow-hidden bg-black',
    )}
  >
    <LiveBuildTimeline />
            {terminalLog.length ? (
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[var(--card-border)]/40 bg-[var(--card)]/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Output
              </span>
              <span className="text-[10px] text-[var(--muted)]">
                {terminalLog.length} {terminalLog.length === 1 ? 'line' : 'lines'}
              </span>
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(terminalLog.join('\n'));
                  }}
                  disabled={terminalLog.length === 0}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-40"
                  title="Copy output"
                  aria-label="Copy output"
                >
                  <AnimatedIcon icon={CopyIcon} size={12} intro={false} />
                </button>
                <button
                  type="button"
                  onClick={() => setLogFullscreen((v) => !v)}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                  title={logFullscreen ? 'Exit full output' : 'Full output'}
                  aria-label={logFullscreen ? 'Exit full output' : 'Full output'}
                >
                  {logFullscreen ? <AnimatedIcon icon={MinimizeIcon} size={12} /> : <AnimatedIcon icon={ExpandIcon} size={12} />}
                </button>
              </div>
            </div>
            ) : null}
            <ComputerTerminal checks={terminalLog} />
          </div>
        ) : null}

        {activeTab === 'preview' ? (
          <div className="h-full flex flex-col min-h-0">
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[var(--card-border)]/40">
              {(['mobile', 'tablet', 'desktop'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setViewport(v)}
                  className={cn('xv-ws-device', viewport === v && 'is-active')}
                  aria-pressed={viewport === v}
                  aria-label={v}
                  title={v[0].toUpperCase() + v.slice(1)}
                >
                  {v === 'mobile' ? <Smartphone className="h-3.5 w-3.5" /> : v === 'tablet' ? <Tablet className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1">
                                <RuntimePreviewControls
                  onReload={() =>
                    setPreviewNonce(
                      (
                        n,
                      ) =>
                        n + 1,
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() => setPreviewFullscreen(true)}
                  className="p-1 rounded text-[var(--muted)] hover:text-[var(--foreground)]"
                  title="Full preview"
                  aria-label="Full preview"
                >
                  <AnimatedIcon icon={ExpandIcon} size={12} />
                </button>
                {deployUrl ? (
                  <a
                    href={deployUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#006aff]"
                  >
                    <ExternalLink className="h-3 w-3" /> Live
                  </a>
                ) : null}
              </div>
            </div>
            {arrangeable ? <ArrangeSections name={arrangeable.path} html={arrangeable.content} /> : null}
            <div className="flex-1 min-h-[280px] overflow-auto bg-[var(--foreground)]/5 p-2">
              <PreviewPane viewport={viewport} nonce={previewNonce} />
            </div>
          </div>
        ) : null}

               {activeTab === 'deploy' ? (
          <div className="h-full overflow-y-auto p-4">
            {buildId ? <BuildDelivery id={buildId} /> : <ProjectDeliveryPanel />}
          </div>
        ) : null}

        {activeTab === 'existing' && EXISTING_SOURCE_ENABLED ? (
          <div className="h-full overflow-y-auto">
            <ExistingSourcePanel />
          </div>
        ) : null}
      </div>

      {/* Full preview. Deliberately its own overlay rather than the panel's expand:
          expanding the panel still wraps the preview in tab chrome and a search row,
          which is not what "see the whole thing" means. This is the rendered product
          edge to edge, with one way out. */}
      {/* On the page itself: inside the panel, "fixed" only fills the panel. */}
      {previewFullscreen && createPortal(
        <div className="fixed inset-0 z-[300] flex flex-col bg-[var(--surface-page,var(--background))]">
          <div className="flex items-center gap-2 border-b border-[var(--card-border)]/50 px-3 py-2">
            <Eye className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xs font-semibold">{projectName || 'Preview'}</span>
            {(['mobile', 'tablet', 'desktop'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewport(v)}
                className={cn('xv-ws-device', viewport === v && 'is-active')}
                aria-pressed={viewport === v}
              >
                {v}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPreviewFullscreen(false)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <AnimatedIcon icon={MinimizeIcon} size={14} />
              Exit full preview
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-auto bg-[var(--foreground)]/5 p-2">
            <PreviewPane viewport={viewport} nonce={previewNonce} />
          </div>
        </div>,
        document.body,
      )}
    </aside>
  );
}
