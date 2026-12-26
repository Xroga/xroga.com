import { withoutDrafts } from '@/lib/chatRunControl';
import type { ChatMessage } from '@/context/TerminalChatContext';
import { rehydrateMessagesWithMedia } from '@/lib/messageRehydration';
import { sanitizeChatMessages } from '@/lib/sanitizeChatMessages';
import { lightCopy, madeWhole, messagesForStorage, safeStorageSet } from '@/lib/storageSafe';
import {
  clearWorkspaceFromIndexedDB,
  loadWorkspaceFromIndexedDB,
  saveWorkspaceToIndexedDB,
} from '@/lib/workspaceSessionStorage';
import { isLegacyFabricatedLiveText } from '@/lib/landingOutcome';
import { getSelectedRepoContext } from '@/lib/repoContext';
import { projectContextKey } from '@/lib/projectContext';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { persistGuestWorkspaceSnapshotIfGuest } from '@/lib/guestWorkspace';
import { forgetOwnChat, openInAnotherTab, ownChat } from '@/lib/tabChat';

const KEY = 'xroga_workspace_session';
/** The chat this tab is on. The other two copies are shared by every tab, so after a refresh they would show whichever tab wrote last. */
const TAB_KEY = 'xroga_workspace_tab';

function readTabSession(): WorkspaceSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const kept = sessionStorage.getItem(TAB_KEY);
    const parsed = kept ? JSON.parse(kept) as WorkspaceSession & { owner?: string } : null;
    // Another account signed in from another tab: what this tab held is not theirs to see.
    return parsed && (parsed.owner ?? '') === cacheOwner() ? parsed : null;
  } catch {
    return null;
  }
}

/** A tab too full for the whole chat still remembers which one it was on. */
function keepForTab(json: string, payload: WorkspaceSession) {
  const owner = cacheOwner();
  if (!safeStorageSet(sessionStorage, TAB_KEY, JSON.stringify({ ...JSON.parse(json) as WorkspaceSession, owner }))) safeStorageSet(sessionStorage, TAB_KEY, JSON.stringify({ ...payload, messages: [], owner }));
}

const cacheOwner = () => localStorage.getItem('xroga-cache-owner') ?? '';

/** The session this tab should open: its own chat after a reload, never one that another tab is showing. */
async function forThisTab(last: WorkspaceSession | null): Promise<WorkspaceSession | null> {
  const own = ownChat();
  if (own && last?.sessionId !== own) {
    const { loadTerminalHistory } = await import('@/lib/terminalHistory');
    const kept = loadTerminalHistory().find((entry) => entry.id === own);
    if (kept?.messages?.length) return { prompt: '', messages: kept.messages, sessionId: own, githubRepoName: kept.githubRepoName, githubBranch: kept.githubBranch, projectRoot: kept.projectRoot, projectContextKey: kept.projectContextKey, updatedAt: kept.updatedAt };
  }
  return last?.sessionId && await openInAnotherTab(last.sessionId) ? null : last;
}

function slimLandingForStorage(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => {
    if (!m.featureOutput || typeof m.featureOutput !== 'object') return m;
    const fo = m.featureOutput as Record<string, unknown>;
    if (fo.type !== 'landing_page') return m;
    const summaryText =
      typeof fo.summary === 'string' && fo.summary.trim()
        ? fo.summary
        : typeof fo.message === 'string' && fo.message.trim()
          ? fo.message
          : 'Build result saved. Review the shipping evidence below.';
    return {
      ...m,
      content:
        m.content?.trim() && !isLegacyFabricatedLiveText(m.content) ? m.content : summaryText,
      featureOutput: {
        type: 'landing_page',
        deployUrl: fo.deployUrl ?? '',
        deployVerified: fo.deployVerified,
        githubRepoUrl: fo.githubRepoUrl,
        githubRepoName: fo.githubRepoName,
        githubPushConfirmed: fo.githubPushConfirmed,
        fullyShipped: fo.fullyShipped,
        handoffReady: fo.handoffReady,
        previewOnly: fo.previewOnly,
        buildOk: fo.buildOk,
        shipped: fo.shipped,
        shipBlockers: fo.shipBlockers,
        shipOutcome: fo.shipOutcome,
        commitSha: fo.commitSha,
        githubBranch: fo.githubBranch,
        projectName: fo.projectName,
        pages: fo.pages,
        features: fo.features,
        designTheme: fo.designTheme,
        needsPayment: fo.needsPayment,
        memoryNote: fo.memoryNote,
        message: fo.message,
        summary: fo.summary ?? summaryText,
        heroImageUrl: fo.heroImageUrl,
        vercelPreviewUrl: fo.vercelPreviewUrl,
        netlifyPreviewUrl: fo.netlifyPreviewUrl,
        scaffoldKind: fo.scaffoldKind,
        userPrompt: fo.userPrompt,
        isUpdate: fo.isUpdate,
        changesSummary: fo.changesSummary,
        completedTodos: fo.completedTodos,
        qa: fo.qa,
        shipVerify: fo.shipVerify,
        nextSteps: fo.nextSteps,
        envSync: fo.envSync,
        html: '',
        css: '',
        js: '',
      },
    };
  });
}

export type WorkspaceSource = 'projects' | 'chats' | 'automation' | 'media' | 'dashboard';

export interface WorkspaceSession {
  prompt: string;
  messages: ChatMessage[];
  sessionId?: string;
  selectedId?: string;
  selectedLabel?: string;
  source?: WorkspaceSource;
  jumpMessageId?: string;
  githubRepoName?: string;
  githubBranch?: string;
  projectRoot?: string;
  projectContextKey?: string;
  updatedAt: string;
}

function readLocalSession(): WorkspaceSession | null {
  if (typeof window === 'undefined') return null;
  const tab = readTabSession();
  if (tab?.messages?.length) return tab;
  try {
    const fromLocal = localStorage.getItem(KEY);
    if (fromLocal) return JSON.parse(fromLocal) as WorkspaceSession;

    const fromSession = sessionStorage.getItem(KEY);
    if (!fromSession) return null;

    const parsed = JSON.parse(fromSession) as WorkspaceSession;
    safeStorageSet(localStorage, KEY, fromSession);
    sessionStorage.removeItem(KEY);
    return parsed;
  } catch {
    return null;
  }
}

function pickNewerSession(a: WorkspaceSession | null, b: WorkspaceSession | null): WorkspaceSession | null {
  if (!a) return b;
  if (!b) return a;
  const aTime = Date.parse(a.updatedAt || '') || 0;
  const bTime = Date.parse(b.updatedAt || '') || 0;
  if (bTime > aTime) return b.messages?.length >= (a.messages?.length ?? 0) ? b : a;
  return a.messages?.length >= (b.messages?.length ?? 0) ? a : b;
}

export function loadWorkspaceSession(): WorkspaceSession | null {
  const session = readLocalSession();
  if (!session) return null;
  const activeKey = useProjectWorkspaceStore.getState().activeProjectContextKey;
  const selected = getSelectedRepoContext();
  const sessionKey = session.projectContextKey || (session.githubRepoName?.includes('/')
    ? projectContextKey({ repo: session.githubRepoName, branch: session.githubBranch || selected?.branch || 'main', projectRoot: session.projectRoot || '/' })
    : null);
  if (activeKey && sessionKey && activeKey !== sessionKey) return null;
  session.projectContextKey = sessionKey || undefined;
  if (session.messages?.length) {
    session.messages = sanitizeChatMessages(session.messages);
  }
  return session;
}

/** A chat this tab only has the name of is read back from where chats are kept. */
async function wholeChat(tab: WorkspaceSession): Promise<WorkspaceSession> {
  const { loadCloudTerminalSession } = await import('@/lib/cloudTerminalSessions');
  const kept = await loadCloudTerminalSession(tab.sessionId!);
  return { ...tab, messages: sanitizeChatMessages(kept?.messages ?? []) };
}

/** Load session + IndexedDB landing builds + media URLs (use after refresh). */
export async function loadWorkspaceSessionHydrated(): Promise<WorkspaceSession | null> {
  try {
    const [fromLocal, fromIndexed] = await Promise.all([
      Promise.resolve(readLocalSession()),
      loadWorkspaceFromIndexedDB(),
    ]);

    const tab = readTabSession();
    // Another tab's chat is never taken in place of this one's: the shared copies count only when they hold the same chat.
    const shared = !tab?.sessionId || fromIndexed?.sessionId === tab.sessionId ? fromIndexed : null;
    // A tab with no chat of its own yet never takes one that another tab is showing.
    const merged = await forThisTab(pickNewerSession(fromLocal, shared));
    if (tab?.sessionId && !merged?.messages?.length) return wholeChat(tab);
    if (!merged?.messages?.length) return merged;
    if (merged === fromLocal) merged.messages = madeWhole(merged.messages, shared?.messages);

    merged.messages = sanitizeChatMessages(merged.messages);
    const { rehydratePersistedMessages } = await import('@/lib/rehydratePersistedMessages');
    const repositoryName =
      merged.githubRepoName?.includes('/')
        ? merged.githubRepoName
        : getSelectedRepoContext()?.repo;
    merged.messages = await rehydratePersistedMessages(merged.messages, repositoryName);
    const activeKey = useProjectWorkspaceStore.getState().activeProjectContextKey;
    const mergedKey = merged.projectContextKey || (repositoryName?.includes('/')
      ? projectContextKey({ repo: repositoryName, branch: merged.githubBranch || getSelectedRepoContext()?.branch || 'main', projectRoot: merged.projectRoot || '/' })
      : null);
    if (activeKey && mergedKey && activeKey !== mergedKey) return null;
    merged.projectContextKey = mergedKey || undefined;
    return merged;
  } catch (err) {
    console.warn('[workspace] hydrate failed, clearing session:', (err as Error).message);
    clearWorkspaceSession();
    return null;
  }
}

export function saveWorkspaceSession(session: Omit<WorkspaceSession, 'updatedAt'>) {
  if (typeof window === 'undefined') return;
  if (!session.messages?.length && !session.prompt?.trim()) return;

  session = { ...session, messages: withoutDrafts(session.messages ?? []) };
  const payload: WorkspaceSession = {
    ...session,
    githubRepoName:
      session.githubRepoName?.includes('/')
        ? session.githubRepoName
        : getSelectedRepoContext()?.repo,
    githubBranch: session.githubBranch || getSelectedRepoContext()?.branch,
    projectRoot: session.projectRoot || getSelectedRepoContext()?.projectRoot || '/',
    projectContextKey: session.projectContextKey || useProjectWorkspaceStore.getState().activeProjectContextKey || undefined,
    messages: messagesForStorage(slimLandingForStorage(session.messages)),
    updatedAt: new Date().toISOString(),
  };

  try {
    let json: string;
    try {
      json = JSON.stringify({ ...payload, messages: lightCopy(payload.messages) });
    } catch {
      const slim: WorkspaceSession = {
        ...payload,
        messages: slimLandingForStorage(rehydrateMessagesWithMedia(payload.messages)).map((m) => ({
          ...m,
          featureOutput:
            m.featureOutput && typeof m.featureOutput === 'object'
              ? (m.featureOutput as { type?: string }).type === 'image'
                ? {
                    type: 'image',
                    imageUrl: (m.featureOutput as { imageUrl?: string }).imageUrl ?? '',
                    prompt: (m.featureOutput as { prompt?: string }).prompt,
                  }
                : (m.featureOutput as { type?: string }).type === 'landing_page'
                  ? m.featureOutput
                  : undefined
              : undefined,
        })),
      };
      json = JSON.stringify(slim);
      payload.messages = slim.messages;
    }

    safeStorageSet(localStorage, KEY, json);
    keepForTab(json, payload);
    persistGuestWorkspaceSnapshotIfGuest(payload);
    void saveWorkspaceToIndexedDB(payload);
  } catch (err) {
    console.warn('[workspace] save failed:', (err as Error).message);
    persistGuestWorkspaceSnapshotIfGuest(payload);
    void saveWorkspaceToIndexedDB(payload);
  }
}

export function clearWorkspaceSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
  forgetOwnChat();
  sessionStorage.removeItem(TAB_KEY);
  void clearWorkspaceFromIndexedDB();
}

export function resumeToDashboard(opts: {
  prompt?: string;
  messages?: ChatMessage[];
  sessionId?: string;
  selectedId: string;
  selectedLabel: string;
  source: WorkspaceSource;
  jumpMessageId?: string;
}) {
  const existing = loadWorkspaceSession();
  const messages = opts.messages?.length
    ? rehydrateMessagesWithMedia(opts.messages)
    : (existing?.messages ?? []);

  saveWorkspaceSession({
    prompt: opts.prompt ?? existing?.prompt ?? '',
    messages,
    sessionId: opts.sessionId ?? existing?.sessionId,
    selectedId: opts.selectedId,
    selectedLabel: opts.selectedLabel,
    source: opts.source,
    jumpMessageId: opts.jumpMessageId,
  });
}
