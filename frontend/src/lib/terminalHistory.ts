import { withoutDrafts } from '@/lib/chatRunControl';
import type { ChatMessage } from '@/context/TerminalChatContext';
import { getSelectedRepoContext } from '@/lib/repoContext';
import { projectContextKey } from '@/lib/projectContext';
import { getActiveSidebarProject } from '@/lib/sidebarProjectTask';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { messagesForStorage, safeStorageSet } from '@/lib/storageSafe';
import { saveTerminalSessionToIndexedDB, deleteTerminalSessionFromIndexedDB } from '@/lib/terminalSessionStorage';
import { isLegacyFabricatedLiveText } from '@/lib/landingOutcome';
import { stableConversationTitle } from './conversationTitle';
import {
  markRepoSessionCloudId,
  registerRepoSession,
  type RepoActivityKind,
} from '@/lib/repoSessionsIndex';
import {
  allocateTerminalNumber,
  pushTerminalSessionToCloud,
} from '@/lib/cloudTerminalSessions';

const KEY = 'xroga_terminal_history';
const BROWSER_KEYWORDS = /scrape|browser|automate|crawl|linkedin jobs|apply to|web search/i;

export type TerminalHistoryKind = 'chat' | 'code' | 'business' | 'mixed' | 'image' | 'research';
export type TerminalHistoryStatus = 'active' | 'stopped' | 'complete';

export interface TerminalHistoryEntry {
  id: string;
  title: string;
  preview: string;
  prompt: string;
  messages: ChatMessage[];
  kind: TerminalHistoryKind;
  /** stopped = user cancelled mid-build (can Retry later) */
  status?: TerminalHistoryStatus;
  githubRepoUrl?: string;
  githubRepoName?: string;
  /** Branch last used with this session (restore fidelity) */
  githubBranch?: string;
  /** Immutable owner context for this task. Added by the v2 context migration. */
  projectContextKey?: string;
  projectRoot?: string;
  /** Supabase project id when synced to cloud */
  cloudProjectId?: string;
  deployUrl?: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

function isAutomationPrompt(prompt: string): boolean {
  return BROWSER_KEYWORDS.test(prompt);
}

function detectKind(messages: ChatMessage[], prompt: string): TerminalHistoryKind {
  const hasLanding = messages.some(
    (m) => (m.featureOutput as { type?: string } | undefined)?.type === 'landing_page'
  );
  const hasImage = messages.some((m) => {
    const t = (m.featureOutput as { type?: string } | undefined)?.type;
    return t === 'image' || t === 'video_studio' || t === 'video_job_pending';
  });
  const isResearch =
    /\b(research|search|find|compare|market|competitor|strategy|advice|hackathon)\b/i.test(prompt) &&
    !hasLanding;
  const isBusiness = /\b(business|startup|dropship|marketing|strategy|revenue|monetiz)\b/i.test(prompt);
  if (hasLanding) return 'code';
  if (hasImage) return 'image';
  if (isResearch || isBusiness) return 'research';
  if (/\b(code|build|api|react|python|script|function|debug|fix)\b/i.test(prompt)) return 'mixed';
  return 'chat';
}

function toActivityKind(kind: TerminalHistoryKind): RepoActivityKind {
  if (kind === 'code') return 'code';
  if (kind === 'image') return 'image';
  if (kind === 'research' || kind === 'business') return 'research';
  if (kind === 'mixed') return 'mixed';
  return 'chat';
}

/**
 * Always prefer the selected repo workspace — chats/images/research belong to that
 * Xroga project. Code may later push to GitHub; chat never goes to GitHub.
 */
function extractProjectMeta(messages: ChatMessage[]) {
  const selectedRepo = getSelectedRepoContext();
  for (let i = messages.length - 1; i >= 0; i--) {
    const fo = messages[i]?.featureOutput as Record<string, unknown> | undefined;
    if (fo?.type === 'landing_page') {
      const repo = selectedRepo?.repo ??
        (typeof fo.githubRepoName === 'string' && fo.githubRepoName.includes('/')
          ? fo.githubRepoName
          : undefined);
      return {
        githubRepoUrl:
          typeof fo.githubRepoUrl === 'string' && fo.githubRepoName === repo
            ? fo.githubRepoUrl
            : repo
              ? `https://github.com/${repo}`
              : undefined,
        githubRepoName: repo,
        githubBranch: selectedRepo?.branch || 'main',
        deployUrl: typeof fo.deployUrl === 'string' ? fo.deployUrl : undefined,
      };
    }
  }
  return {
    githubRepoUrl: selectedRepo?.repo ? `https://github.com/${selectedRepo.repo}` : undefined,
    githubRepoName: selectedRepo?.repo,
    githubBranch: selectedRepo?.branch || undefined,
  };
}

export function loadTerminalHistory(): TerminalHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TerminalHistoryEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry) => {
      const projectRoot = entry.projectRoot || '/';
      const contextKey = entry.projectContextKey || (
        entry.githubRepoName?.includes('/')
          ? projectContextKey({ repo: entry.githubRepoName, branch: entry.githubBranch || 'main', projectRoot })
          : undefined
      );
      return ({
      ...entry, projectRoot, projectContextKey: contextKey,
      preview: isLegacyFabricatedLiveText(entry.preview)
        ? 'Build result saved · verify GitHub and deployment evidence'
        : entry.preview,
      messages: Array.isArray(entry.messages)
        ? entry.messages.map((message) =>
            isLegacyFabricatedLiveText(message.content)
              ? {
                  ...message,
                  content: 'Build result saved. Review the shipping evidence below.',
                }
              : message,
          )
        : [],
    }); });
  } catch {
    return [];
  }
}

function save(entries: TerminalHistoryEntry[]) {
  if (typeof window === 'undefined') return;
  const slim = entries.slice(0, 100).map((e) => ({
    ...e,
    messages: messagesForStorage(e.messages),
  }));
  safeStorageSet(localStorage, KEY, JSON.stringify(slim));
}

function detectStatus(messages: ChatMessage[], kind: TerminalHistoryKind): TerminalHistoryStatus {
  if (messages.some((m) => m.buildStopped)) return 'stopped';
  if (kind === 'code' || messages.some((m) => (m.featureOutput as { type?: string } | undefined)?.type === 'landing_page')) {
    return 'complete';
  }
  return 'active';
}

export function saveTerminalHistorySession(opts: {
  sessionId: string;
  /** Bind deferred sidebar sync to the account that created this snapshot. */
  ownerId?: string;
  prompt: string;
  messages: ChatMessage[];
  /** A settled answer can go directly to the existing account-scoped save queue. */
  flushSidebar?: boolean;
  status?: TerminalHistoryStatus;
  /** Force bind under this repo (selected workspace) even if localStorage briefly lags */
  forceRepo?: string;
  forceBranch?: string;
}): TerminalHistoryEntry | null {
  if (!opts.messages.length) return null;
  opts = { ...opts, messages: withoutDrafts(opts.messages) };

  const existing = loadTerminalHistory().find((e) => e.id === opts.sessionId);
  const firstUser = existing?.messages?.find(m => m.role === 'user' && m.content?.trim())
    ?? opts.messages.find(m => m.role === 'user' && m.content?.trim());
  const titlePrompt = firstUser?.content?.trim() || existing?.prompt?.trim() || opts.prompt.trim();
  // Every genuine conversation is saved, including browser/automation-related requests.
  // Execution records remain separate and must not be inferred from prompt wording.

  const preview =
    opts.messages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.content)
      .join(' ')
      .slice(0, 200) || titlePrompt.slice(0, 200);

  const meta = extractProjectMeta(opts.messages);
  const now = new Date().toISOString();
  const kind = detectKind(opts.messages, titlePrompt);
  const status = opts.status ?? detectStatus(opts.messages, kind);

  // Sticky: once a session is bound to a repo, never relocate it when the user
  // selects a different repo (old #1 must stay under the old folder).
  const stickyRepo = existing?.githubRepoName?.includes('/') ? existing.githubRepoName : undefined;
  const forcedRepo =
    !stickyRepo && opts.forceRepo?.includes('/') ? opts.forceRepo : undefined;
  const githubRepoName =
    stickyRepo ??
    forcedRepo ??
    (meta.githubRepoName?.includes('/') ? meta.githubRepoName : undefined) ??
    getSelectedRepoContext()?.repo;
  const githubBranch = stickyRepo
    ? existing?.githubBranch || opts.forceBranch?.trim() || meta.githubBranch || 'main'
    : opts.forceBranch?.trim() ||
      meta.githubBranch ||
      existing?.githubBranch ||
      getSelectedRepoContext()?.branch ||
      'main';
  const projectRoot = existing?.projectRoot || getSelectedRepoContext()?.projectRoot || '/';
  const contextKey = existing?.projectContextKey || (githubRepoName
    ? projectContextKey({ repo: githubRepoName, branch: githubBranch, projectRoot })
    : undefined);

  // Repo order stays numbered; display titles are independent of that order.
  const terminalNumber = githubRepoName?.includes('/')
    ? allocateTerminalNumber(opts.sessionId, githubRepoName)
    : undefined;

  const entry: TerminalHistoryEntry = {
    id: opts.sessionId,
    title: stableConversationTitle(existing?.title, undefined, titlePrompt),
    preview,
    prompt: titlePrompt,
    messages: opts.messages,
    kind,
    status,
    githubRepoUrl: meta.githubRepoUrl ?? (githubRepoName ? `https://github.com/${githubRepoName}` : undefined),
    githubRepoName,
    githubBranch,
    projectContextKey: contextKey,
    projectRoot,
    cloudProjectId: existing?.cloudProjectId,
    deployUrl: meta.deployUrl ?? existing?.deployUrl,
    messageCount: opts.messages.length,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const rest = loadTerminalHistory().filter((e) => e.id !== opts.sessionId);
  save([entry, ...rest]);
  void saveTerminalSessionToIndexedDB(entry);
  // Project membership is durable sidebar metadata, not a GitHub or model-routing side effect.
  const ownerId = opts.ownerId;
  const activeProjectAtSave = ownerId ? getActiveSidebarProject(ownerId) : null;
  if (activeProjectAtSave) void import('@/lib/sidebarOrganization').then(({scheduleProjectConversationLink})=>scheduleProjectConversationLink(entry,activeProjectAtSave));
  // Non-GitHub chats need the same cross-device restoration capability.
  if (ownerId && !entry.githubRepoName?.includes('/')) {
    void import('@/lib/sidebarOrganization').then(({scheduleSidebarChatSave}) => scheduleSidebarChatSave(ownerId,entry,opts.flushSidebar));
  }

  if (entry.githubRepoName?.includes('/') && terminalNumber) {
    registerRepoSession({
      githubRepoName: entry.githubRepoName,
      githubBranch: entry.githubBranch,
      title: entry.title,
      sessionId: entry.id,
      cloudProjectId: entry.cloudProjectId,
      status: entry.status,
      activityKind: toActivityKind(kind),
    });
    void pushTerminalSessionToCloud(entry);
  }

  if (contextKey === useProjectWorkspaceStore.getState().activeProjectContextKey) {
    useProjectWorkspaceStore.getState().setActiveTaskSession(entry.id, contextKey);
  }

  return entry;
}

/** Force-upload an already-saved session so prior #N is durable before clearing. */
export async function flushTerminalHistorySessionToCloud(sessionId: string): Promise<void> {
  const entry = loadTerminalHistory().find((e) => e.id === sessionId);
  if (!entry?.githubRepoName?.includes('/') || !entry.messages?.length) return;
  const { flushTerminalSessionToCloud } = await import('@/lib/cloudTerminalSessions');
  await flushTerminalSessionToCloud(entry);
}

export function removeTerminalHistoryEntry(id: string) {
  save(loadTerminalHistory().filter((e) => e.id !== id));
  void deleteTerminalSessionFromIndexedDB(id);
}

/** Link a local terminal session to a Supabase projects row (cloud badge in sidebar). */
export function attachCloudProjectId(sessionId: string, cloudProjectId: string) {
  const entries = loadTerminalHistory();
  const next = entries.map((e) =>
    e.id === sessionId ? { ...e, cloudProjectId, updatedAt: new Date().toISOString() } : e
  );
  save(next);
  const hit = next.find((e) => e.id === sessionId);
  if (hit) void saveTerminalSessionToIndexedDB(hit);
  markRepoSessionCloudId(sessionId, cloudProjectId);
}

export function isTerminalHistoryEntry(entry: TerminalHistoryEntry): boolean {
  if (isAutomationPrompt(entry.prompt)) return false;
  return true;
}
