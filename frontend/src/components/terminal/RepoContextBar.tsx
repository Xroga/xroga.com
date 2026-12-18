'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Loader2 } from 'lucide-react';
import { api, type GitHubRepo } from '@/lib/api';
import { getCachedRepoAnalysis, setCachedRepoAnalysis } from '@/lib/repoAnalysisCache';
import { ChatBarPortalPopover } from '@/components/ui/ChatBarPortalPopover';
import { GITHUB_CONNECTED_EVENT } from '@/lib/githubEvents';
import {
  consumeFreshTerminalIntent,
  markFreshTerminalIntent,
  clearSelectedRepoContext,
  getSelectedRepoContext,
  saveSelectedRepoContext,
  getNewRepoVisibility,
  saveNewRepoVisibility,
  type NewRepoVisibility,
  PROJECT_CONTEXT_CHANGED_EVENT,
} from '@/lib/repoContext';
import {
  GITHUB_PROJECT_SAVED_EVENT,
  GITHUB_REPO_CONTEXT_EVENT,
  OPEN_REPO_PICKER_EVENT,
  REPO_CONTEXT_CLEARED_EVENT,
  notifyGithubRepoContext,
  notifyRepoContextCleared,
} from '@/lib/githubProjectEvents';
import { useTerminalChat } from '@/context/TerminalChatContext';
import { cn } from '@/lib/utils';
import { projectContextKey } from '@/lib/projectContext';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { SidebarMovingTitle } from '@/components/layout/SidebarMovingTitle';
import { getActiveSidebarProject } from '@/lib/sidebarProjectTask';
import { passiveRepositorySelection } from '@/lib/passiveRepositorySelection';

const STORAGE_KEY = 'xroga-repo-context';
const REPO_LIST_CACHE_KEY = 'xroga-repo-list-cache';
const REPO_LIST_CACHE_TTL_MS = 5 * 60_000;

interface RepoListSnapshot {
  connected: boolean;
  repos: GitHubRepo[];
  defaultRepo?: string | null;
  verifiedAt: number;
}

let repoListRequest: Promise<RepoListSnapshot> | null = null;

function readRepoListSnapshot(): RepoListSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(REPO_LIST_CACHE_KEY) ?? 'null') as RepoListSnapshot | null;
    if (!parsed || !Array.isArray(parsed.repos) || typeof parsed.verifiedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchRepoListSnapshot(force = false): Promise<RepoListSnapshot> {
  const cached = readRepoListSnapshot();
  if (!force && cached && Date.now() - cached.verifiedAt < REPO_LIST_CACHE_TTL_MS) return cached;
  if (repoListRequest) return repoListRequest;
  repoListRequest = (async () => {
    const status = await api.github.status();
    const repos = status.connected ? (await api.github.listRepos()).repos : [];
    const snapshot: RepoListSnapshot = {
      connected: status.connected,
      repos,
      defaultRepo: status.defaultRepo,
      verifiedAt: Date.now(),
    };
    localStorage.setItem(REPO_LIST_CACHE_KEY, JSON.stringify(snapshot));
    return snapshot;
  })().finally(() => {
    repoListRequest = null;
  });
  return repoListRequest;
}

interface RepoContextBarProps {
  outside?: boolean;
  /**
   * Renders inside the composer's bottom row rather than as its own row above it.
   * Everything still works; the difference is that it stays on one line, truncates
   * instead of scrolling, and shows a spinner rather than the words
   * "Loading repositories…" while it waits.
   */
  compact?: boolean;
}

export function RepoContextBar({ outside, compact }: RepoContextBarProps) {
  const { messages, restoreTerminalSession, startNewChat } = useTerminalChat();
  const repoLocked = messages.length > 0;
  const [connected, setConnected] = useState(false);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('main');
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [repoSummary, setRepoSummary] = useState<string | null>(null);
  const [repoTech, setRepoTech] = useState<string[]>([]);
  const [contextNotice, setContextNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<'repo' | 'branch' | null>(null);
  // Only consulted when no repo is selected, i.e. when this build will create one.
  // Initialised to 'private' rather than from storage so the first server-rendered paint
  // can never show "Public" for a user whose stored value has not been read yet.
  const [newRepoVisibility, setNewRepoVisibility] = useState<NewRepoVisibility>('private');
  const repoAnchorRef = useRef<HTMLButtonElement>(null);
  const branchAnchorRef = useRef<HTMLButtonElement>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showContextNotice = useCallback((message: string) => {
    setContextNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setContextNotice(null);
    }, 1800);
  }, []);

  useEffect(() => () => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    setNewRepoVisibility(getNewRepoVisibility());
  }, []);

  const loadBranches = useCallback(async (fullName: string, preferred?: string) => {
    const fallback = preferred?.trim() || 'main';
    const [owner, repo] = fullName.split('/');
    if (!owner || !repo) return fallback;
    setLoadingBranches(true);
    try {
      const { branches: list } = await api.github.listBranches(owner, repo);
      const names = list.map((b) => b.name);
      setBranches(names);
      const next =
        preferred?.trim()
          ? preferred.trim()
          : names.includes('main')
            ? 'main'
            : names[0] ?? 'main';
      setSelectedBranch(next);
      return next;
    } catch {
      // A passive branch-list refresh is not authority to switch the project.
      // Keep the canonical branch through transient GitHub failures or partial lists.
      setBranches(preferred?.trim() ? [fallback] : []);
      setSelectedBranch(fallback);
      return fallback;
    } finally {
      setLoadingBranches(false);
    }
  }, []);

  const analyzeRepo = useCallback(async (fullName: string, branch: string, force = false, announce = true) => {
    const requestedKey = projectContextKey({ repo: fullName, branch, projectRoot: '/' });
    const stillActive = () => useProjectWorkspaceStore.getState().activeProjectContextKey === requestedKey;
    if (!stillActive()) return;
    if (!force) {
      const cached = getCachedRepoAnalysis(fullName, branch);
      if (cached && stillActive()) {
        setRepoSummary(cached.summary);
        setRepoTech(cached.techStack ?? []);
        if (announce) showContextNotice(`${fullName} · ${cached.fileCount.toLocaleString()} existing files ready to update`);
        return;
      }
    }

    setAnalyzing(true);
    setRepoSummary(null);
    try {
      const result = await api.github.analyzeRepo(fullName, branch, { lite: true });
      if (!stillActive()) return;
      setRepoSummary(result.summary);
      setRepoTech(result.techStack ?? []);
      setCachedRepoAnalysis({
        repo: fullName,
        branch,
        summary: result.summary,
        techStack: result.techStack ?? [],
        fileCount: result.fileCount,
        scannedAt: Date.now(),
      });
      if (announce) showContextNotice(`${fullName} · ${result.fileCount.toLocaleString()} existing files ready to update`);
    } catch {
      if (stillActive()) setRepoSummary(null);
    } finally {
      if (stillActive()) setAnalyzing(false);
    }
  }, [showContextNotice]);

  const refresh = useCallback(async (force = false) => {
    if (!readRepoListSnapshot()) setLoadingRepos(true);
    try {
      const snapshot = await fetchRepoListSnapshot(force);
      if (!snapshot.connected) {
        setConnected(false);
        setRepos([]);
        setSelectedRepo(null);
        return;
      }
      setConnected(true);
      const list = snapshot.repos;
      setRepos(list);

      const canonical = getSelectedRepoContext();
      const savedRepo = canonical?.repo ?? null;
      const savedBranch = canonical?.branch ?? null;

      const { hasFreshTerminalIntent } = await import('@/lib/repoContext');
      const freshTerminal = hasFreshTerminalIntent();

      // A fresh repository intent must not silently rebind the previous repository.
      const defaultRepo = passiveRepositorySelection({repositories:list.map(r=>r.fullName),selected:savedRepo,
        fresh:freshTerminal,projectSelected:!!getActiveSidebarProject(),defaultRepository:snapshot.defaultRepo,repositoryLocked:repoLocked});

      setSelectedRepo(defaultRepo);
      if (defaultRepo) {
        const meta = list.find((r) => r.fullName === defaultRepo);
        const branchHint = savedBranch || meta?.defaultBranch;
        if (!branchHint) throw new Error('GitHub did not return a default branch');
        // A repository-list refresh is passive. Another Workspace tab may have its own
        // in-memory context, so writing it here would silently replace the context the user
        // most recently chose elsewhere. Only bootstrap when no canonical context exists.
        if (!canonical) saveSelectedRepoContext({ repo: defaultRepo, branch: branchHint });
        const selectionVersion = useProjectWorkspaceStore.getState().transitionVersion;
        const sidebarProject = getActiveSidebarProject()?.projectId ?? null;
        const branch = await loadBranches(defaultRepo, branchHint);
        // Clearing or switching a project while the network request is pending
        // fences the old bootstrap. Never restore it after that explicit action.
        if (!canonical && (useProjectWorkspaceStore.getState().transitionVersion !== selectionVersion
          || (getActiveSidebarProject()?.projectId ?? null) !== sidebarProject)) return;
        if (!canonical) saveSelectedRepoContext({ repo: defaultRepo, branch });
        // Defer lite analyze so the repo picker paints first
        // Restore metadata silently. A reload should not replay a transient status
        // message or make the otherwise-stable workspace look as if it moved.
        const runAnalyze = () => void analyzeRepo(defaultRepo, branch, false, false);
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          (
            window as Window & {
              requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
            }
          ).requestIdleCallback(runAnalyze, { timeout: 1200 });
        } else {
          globalThis.setTimeout(runAnalyze, 200);
        }
      } else if (freshTerminal) {
        // Keep selection cleared for an explicit new repository.
        setSelectedBranch('main');
      }
    } catch {
      setConnected(false);
      setRepos([]);
    } finally {
      setLoadingRepos(false);
    }
  }, [loadBranches, analyzeRepo, repoLocked]);

  useEffect(() => {
    const hadCache = Boolean(readRepoListSnapshot());
    void refresh(false).then(() => {
      if (hadCache) void refresh(true);
    });
    const onConnected = () => void refresh(true);
    // Another tab's write to storage is not a reason to ask GitHub again: this list writes its own cache to storage, so
    // two open tabs answering each other's writes asked GitHub every few seconds for as long as both stayed open.
    // Only a change of the chosen repository is followed, and that needs no request.
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) onCanonicalContext();
    };
    const onCanonicalContext = () => {
      const context = getSelectedRepoContext();
      setSelectedRepo(context?.repo || null);
      setSelectedBranch(context?.branch || 'main');
      if (!context) setRepoSummary(null);
    };
    const onProjectSaved = () => void refresh(true);
    const onRepoContext = (e: Event) => {
      const detail = (e as CustomEvent<{ repo?: string; branch?: string }>).detail;
      if (!detail?.repo?.includes('/')) return;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ repo: detail.repo, branch: detail.branch ?? 'main' }),
      );
      void refresh(false);
    };
    const onCleared = () => {
      setSelectedRepo(null);
      setSelectedBranch('main');
      setRepoSummary(null);
      setOpen(null);
      showContextNotice('New repository · no files selected yet');
    };
    const onOpenPicker = () => {
      setSelectedRepo(null);
      setSelectedBranch('main');
      setRepoSummary(null);
      // Force chatbar "Select repository" dropdown open
      window.setTimeout(() => setOpen('repo'), 30);
    };
    window.addEventListener(GITHUB_CONNECTED_EVENT, onConnected);
    window.addEventListener(GITHUB_REPO_CONTEXT_EVENT, onRepoContext);
    window.addEventListener(GITHUB_PROJECT_SAVED_EVENT, onProjectSaved);
    window.addEventListener(REPO_CONTEXT_CLEARED_EVENT, onCleared);
    window.addEventListener(OPEN_REPO_PICKER_EVENT, onOpenPicker);
    window.addEventListener('storage', onStorage);
    window.addEventListener(PROJECT_CONTEXT_CHANGED_EVENT, onCanonicalContext);
    return () => {
      window.removeEventListener(GITHUB_CONNECTED_EVENT, onConnected);
      window.removeEventListener(GITHUB_REPO_CONTEXT_EVENT, onRepoContext);
      window.removeEventListener(GITHUB_PROJECT_SAVED_EVENT, onProjectSaved);
      window.removeEventListener(REPO_CONTEXT_CLEARED_EVENT, onCleared);
      window.removeEventListener(OPEN_REPO_PICKER_EVENT, onOpenPicker);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(PROJECT_CONTEXT_CHANGED_EVENT, onCanonicalContext);
    };
  }, [refresh, showContextNotice]);

  async function selectRepo(fullName: string) {
    const meta = repos.find((r) => r.fullName === fullName);
    const branchHint = meta?.defaultBranch;
    if (!branchHint) {
      showContextNotice('GitHub did not return a branch for this repository');
      return;
    }

    // Mid-chat repo switch: keep the old #N under its repo, start a blank session for the new one.
    const prev = getSelectedRepoContext();
    const targetKey = projectContextKey({ repo: fullName, branch: branchHint, projectRoot: '/' });
    const previousKey = prev?.repo?.includes('/') ? projectContextKey(prev) : null;
    if (previousKey === targetKey) {
      setSelectedRepo(fullName);
      setSelectedBranch(branchHint);
      setOpen(null);
      return;
    }
    let startedFreshSession = false;
    // Attaching a first repository keeps the conversation. Changing from an
    // existing repository to another creates a new task to prevent wrong-repo writes.
    if (previousKey && previousKey !== targetKey && messages.length > 0) {
      startNewChat();
      startedFreshSession = true;
    }

    setSelectedRepo(fullName);
    setSelectedBranch(branchHint);
    setOpen(null);
    saveSelectedRepoContext({ repo: fullName, branch: branchHint });
    notifyGithubRepoContext(fullName, branchHint);
    const branch = await loadBranches(fullName, branchHint);
    saveSelectedRepoContext({ repo: fullName, branch });
    // Sync sidebar — sticky binding keeps prior terminals under their own folders
    const { syncRepoTerminalSessions } = await import('@/lib/syncRepoTerminalSessions');
    syncRepoTerminalSessions();
    if (branch !== branchHint) notifyGithubRepoContext(fullName, branch);
    void analyzeRepo(fullName, branch, false);
    try {
      await api.github.updateSettings('manual', fullName);
    } catch { /* non-blocking */ }

    // New Terminal flow: keep blank workspace so the next chat creates #1 / #2.
    // Only auto-resume when user is NOT starting a fresh terminal.
    if (consumeFreshTerminalIntent() || startedFreshSession) {
      window.dispatchEvent(new CustomEvent('xroga-resume-workspace'));
      return;
    }

    if (messages.length === 0) {
      try {
        const { loadBestTerminalForRepo } = await import('@/lib/restoreRepoTerminal');
        const best = await loadBestTerminalForRepo(fullName);
        if (best?.messages?.length) {
          await restoreTerminalSession({
            sessionId: best.id,
            prompt: best.prompt,
            messages: best.messages,
            selectedId: best.id,
            selectedLabel: best.title,
            source: 'projects',
            jumpMessageId: best.messages[best.messages.length - 1]?.id,
            githubRepoName: best.githubRepoName,
          });
        }
      } catch {
        /* non-blocking */
      }
    }
  }

  async function selectBranch(name: string) {
    if (name === selectedBranch) { setOpen(null); return; }
    setSelectedBranch(name);
    setOpen(null);
    if (selectedRepo) {
      const current = getSelectedRepoContext();
      const targetKey = projectContextKey({ repo: selectedRepo, branch: name, projectRoot: current?.projectRoot || '/' });
      const changesContext = Boolean(current?.repo && projectContextKey(current) !== targetKey);
      if (current?.repo && !changesContext) return;
      if (changesContext) startNewChat();
      saveSelectedRepoContext({ repo: selectedRepo, branch: name, projectRoot: current?.projectRoot || '/' });
      notifyGithubRepoContext(selectedRepo, name);
      void analyzeRepo(selectedRepo, name, false);
    }
  }

  function startWithNewRepository() {
    markFreshTerminalIntent();
    clearSelectedRepoContext();
    notifyRepoContextCleared();
    setSelectedRepo(null);
    setSelectedBranch('main');
    setRepoSummary(null);
    setRepoTech([]);
    setOpen(null);
    if (messages.length > 0) startNewChat();
    showContextNotice('New repository selected · it will be created when you start work');
  }

  if (!connected && !loadingRepos) return null;

  if (loadingRepos) {
    // Compact shows the spinner alone. A sentence of status text in a control row is
    // noise, and it is also the widest this element ever gets, so the row reflowed
    // the moment repositories finished loading.
    if (compact) {
      return null;
    }
    return (
      <div className={cn('flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted)]', outside ? 'py-0' : 'py-1')}>
        <Loader2 className="w-3 h-3 animate-spin opacity-60" />
        <span>Loading repositories…</span>
      </div>
    );
  }

  const textTriggerClass =
    'inline-flex items-center gap-0.5 cursor-pointer select-none font-semibold text-[var(--foreground)] hover:opacity-75 transition-opacity outline-none focus-visible:ring-1 focus-visible:ring-[var(--foreground)]';

  return (
    <>
      <div
        className={cn(
          'flex items-center text-[10px] font-mono text-[var(--foreground)]',
          compact
            ? 'xv-repo-chip xv-repo-chip--compact gap-1.5 max-w-full min-w-0 overflow-hidden'
            : 'gap-2 overflow-x-auto scrollbar-hide',
          !compact && (outside ? 'px-0 py-0' : 'px-2 sm:px-3 py-1 border-0')
        )}
      >
      <div className={cn('relative shrink-0', compact && 'xv-repo-identity')}>
          <>
            <button
              type="button"
              ref={repoAnchorRef}
              aria-label={selectedRepo ? `Repository ${selectedRepo}. Choose another repository` : 'Choose a repository'}
              aria-expanded={open === 'repo'}
              onClick={() => setOpen(open === 'repo' ? null : 'repo')}
              className={textTriggerClass}
            >
              <span className="xv-repo-name" title={selectedRepo ?? undefined}>
                <SidebarMovingTitle text={selectedRepo?.split('/').at(-1) ?? 'No repository'} />
              </span>
              <ChevronDown className={cn('w-3 h-3 opacity-50 transition-transform', open === 'repo' && 'rotate-180')} />
            </button>
            <ChatBarPortalPopover open={open === 'repo'} onClose={() => setOpen(null)} anchorRef={repoAnchorRef} width={300}>
              <div className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] shadow-2xl p-1 max-h-[260px] overflow-y-auto">
                <p className="px-2.5 py-1 text-[10px] text-[var(--muted)]">GitHub repositories</p>
                <ul>
                {repos.map((r) => (
                  <li key={r.fullName}>
                    <button
                      type="button"
                      onClick={() => void selectRepo(r.fullName)}
                      className={cn(
                        'block w-full px-2.5 py-1.5 rounded-lg text-left text-[10px] cursor-pointer truncate hover:bg-white/10',
                        r.fullName === selectedRepo && 'font-semibold'
                      )}
                    >
                      {r.fullName}
                    </button>
                  </li>
                ))}
                </ul>
                <button type="button" onClick={startWithNewRepository} className="w-full rounded-lg border-t border-[var(--card-border)] px-2.5 py-2 text-left text-[10px] font-semibold hover:bg-white/10">+ New repository</button>
                {!selectedRepo ? <div className="flex gap-1 px-2 pb-1" role="group" aria-label="New repository visibility">
                  {(['private', 'public'] as const).map((value) => <button key={value} type="button" aria-pressed={newRepoVisibility === value} onClick={() => { setNewRepoVisibility(value); saveNewRepoVisibility(value); }} className={cn('rounded border border-[var(--card-border)] px-2 py-1 text-[10px] capitalize', newRepoVisibility === value && 'bg-[var(--foreground)]/10 font-semibold')}>{value}</button>)}
                </div> : null}
              </div>
            </ChatBarPortalPopover>
          </>
      </div>

      {selectedRepo ? (
        <>
          <span className="xv-repo-slash text-[var(--muted)] opacity-40">/</span>

          <div className={cn('relative shrink-0', compact && 'xv-repo-branch')}>
              <>
                <button
                  type="button"
                  ref={branchAnchorRef}
                  disabled={loadingBranches}
                  aria-label={`Branch ${selectedBranch}. Choose another branch`}
                  aria-expanded={open === 'branch'}
                  onClick={() => !loadingBranches && setOpen(open === 'branch' ? null : 'branch')}
                  className={cn(textTriggerClass, loadingBranches && 'opacity-60 pointer-events-none')}
                >
                  {loadingBranches ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    selectedBranch
                  )}
                  <ChevronDown className={cn('w-3 h-3 opacity-50 transition-transform', open === 'branch' && 'rotate-180')} />
                </button>
                <ChatBarPortalPopover open={open === 'branch'} onClose={() => setOpen(null)} anchorRef={branchAnchorRef} width={180}>
                  <ul className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] shadow-2xl p-1 max-h-[200px] overflow-y-auto">
                    {branches.map((b) => (
                      <li key={b}>
                        <button
                          type="button"
                          onClick={() => void selectBranch(b)}
                          className={cn(
                            'block w-full px-2.5 py-1.5 rounded-lg text-left text-[10px] cursor-pointer hover:bg-white/10',
                            b === selectedBranch && 'font-semibold'
                          )}
                        >
                          {b}
                        </button>
                      </li>
                    ))}
                  </ul>
                </ChatBarPortalPopover>
              </>
          </div>
        </>
      ) : null}

      {(analyzing || repoSummary) && selectedRepo && (
        <span className={cn('text-[9px] text-[var(--muted)] truncate max-w-[200px] sm:max-w-[360px] shrink-0', compact && 'xv-repo-analysis')} title={repoSummary ?? undefined}>
          {analyzing ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Scanning repo metadata…
            </span>
          ) : (
            <>
              {repoTech.length > 0 && (
                <span className="text-[var(--accent)] mr-1">{repoTech.slice(0, 2).join(' · ')}</span>
              )}
              <span title="Quick metadata scan (file tree + stack). Full file bodies load when you ask to update.">
                {repoSummary}
              </span>
            </>
          )}
        </span>
      )}
      </div>
      {compact && contextNotice && typeof document !== 'undefined'
        ? createPortal(
            <div className="xv-repo-context-notice" role="status" aria-live="polite">
              {contextNotice}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
