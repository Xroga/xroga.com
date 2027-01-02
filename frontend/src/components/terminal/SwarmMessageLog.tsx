'use client';

import { CARRY_ON, interruptedTask } from '@/lib/computer/checkpoint';
import { unfinishedReplyText } from '@/lib/chatRunControl';
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback, lazy, Suspense } from 'react';
import { useTerminalChat } from '@/context/TerminalChatContext';
import { AnswerSourcesContext } from '@/lib/answerSources';
import { allowSaved } from '@/lib/offeredPictures';
import { useTerminalScroll } from '@/context/TerminalScrollContext';
import { useThemeStore } from '@/store/useThemeStore';
import { useAppStore } from '@/store/useAppStore';
import { ModernResponseText } from './ReasoningAndFollowUps';
import { showsSourcesInline } from '@/lib/inlineCitations';
import { FeatureOutputView } from './FeatureOutputView';
import { readNativeWorkspaceAnswer, readNativeWorkspaceProse, NativeWorkspaceAnswer, buildNativeOpenUiShare } from '@/components/native-openui/NativeWorkspaceAnswer';
import { appendCitationReferences } from '@/lib/xrogaCitations';
import { ConversationTurnV2 } from '@/components/response-experience-v2/ConversationTurnV2';
import { messageStamp } from '@/lib/workStamp';
import { buildIdsIn } from '@/lib/browserBuilder/runner';
import { responseTextV2 } from '@/components/response-experience-v2/exportText';
import { conversationActivityV2 } from '@/components/response-experience-v2/conversation';
import { coalesceActivity, mergeActivitySnapshots } from '@/lib/terminal/activityPresentation';
import conversationStyles from '@/components/response-experience-v2/conversation-v2.module.css';
import { ResponseExperienceGate } from '@/components/response-experience-v2/ResponseExperienceGate';
import { ChatErrorBoundary } from './ChatErrorBoundary';
import { StoppedBuildResumeCard } from './StoppedBuildResumeCard';
import { CapacityUnavailableCard } from './CapacityUnavailableCard';
import { UpdateFileTrail } from './UpdateFileTrail';
import { ResponseSources } from './ResponseSources';
import { ResponseSourceScope } from './ResponseSourceScope';
import { webSourcesToRichResults } from '@/lib/xrogaWebResultAdapter';
const XrogaRichResultsView = lazy(() => import('./XrogaRichResultsView').then((module) => ({ default: module.XrogaRichResultsView })));
import { promptWantsLiveResearch } from '@/lib/researchWait';
import { shareableDocumentText } from '@/lib/xrogaShareableOutput';
import { publicAnswerText } from '@/lib/publicAnswerText';
import { isQuickConversationPrompt } from '@/lib/terminal/executionIntent';
import { WorkspacePeopleControls } from './WorkspacePeopleControls';
import { usePrivacyStore } from '@/store/usePrivacyStore';
import { useHydrated } from '@/hooks/useHydrated';
import { loadWorkspaceSession } from '@/lib/workspacePersistence';
import { cn } from '@/lib/utils';
import { TerminalSkinPicker } from './TerminalSkinPicker';
import { TerminalLiveActivity } from './TerminalLiveActivity';
import { RequiredInteractionCards } from './RequiredInteractionCards';
import { openInteractionsForTurn } from '@/lib/terminal/requiredInteractions';
import { ChatTurnRail, buildChatTurns } from './ChatTurnRail';
import {
  rollbackProjectUpdate,
  rollbackSnapshotsEqual,
} from '@/lib/rollbackProjectUpdate';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { WorkspaceLauncher } from './WorkspaceLauncher';
import toast from 'react-hot-toast';
import { TriangleAlert } from 'lucide-react';
import { WorkspaceIdentityMenu } from './WorkspaceIdentityMenu';
import { AnimatedIcon } from '@/components/icons/animated/AnimatedIcon';
import { ExpandIcon } from '@/components/icons/animated/ExpandIcon';
import { MinimizeIcon } from '@/components/icons/animated/MinimizeIcon';

const AGENT_STYLES: Record<string, string> = {
  architect: 'text-[var(--primary)]',
  builder: 'text-[var(--accent)]',
  reviewer: 'text-[var(--warning)]',
  qa: 'text-[var(--muted)]',
  truth_council: 'text-[var(--foreground)]',
  complete: 'text-[var(--foreground)]',
};

interface SwarmMessageLogProps {
  compact?: boolean;
  incognito?: boolean;
  /**
   * Render only the transcript, with no window frame and no title bar.
   *
   * The workspace shell owns both of those now — it is one application window whose
   * toolbar must stay put while the history scrolls beneath it, which a title bar
   * living inside the scrolling component cannot do. The standalone usages (the
   * compact project view, the incognito room) still render their own frame.
   */
  chromeless?: boolean;
}

/**
 * The element that actually scrolls the transcript.
 *
 * Resolved rather than assumed because the transcript appears in three places with
 * three different scrolling surfaces: inside the workspace shell's terminal pane, and
 * on ordinary pages where the page itself scrolls. Getting this wrong does not throw —
 * it silently disables "jump to latest" and the read-position tracking, so it is worth
 * naming in one place.
 */
function transcriptScrollRoot(transcript: HTMLElement | null): HTMLElement {
  return transcript?.closest<HTMLElement>('.xv-terminal-scroll, main.flex-1.overflow-y-auto')
    ?? document.documentElement;
}

function isEarlierThanLatestTurn(messages: ReadonlyArray<{ id: string; role: string }>, id: string): boolean {
  const at = messages.findIndex((message) => message.id === id);
  return at >= 0 && at < messages.findLastIndex((message) => message.role === 'user');
}

function scrollToMessage(root: HTMLElement, message: HTMLElement, behavior: ScrollBehavior, offset = 18) {
  const top = root === document.documentElement ? 0 : root.getBoundingClientRect().top + root.clientTop;
  root.scrollTo({ top: root.scrollTop + message.getBoundingClientRect().top - top - offset, behavior });
}

/** Where the last words end. The blank room kept under the newest prompt comes after them and is not part of the chat. */
function endOfTranscript(root: HTMLElement, space: HTMLElement | null): number {
  return Math.max(0, root.scrollHeight - (space?.offsetHeight ?? 0) - root.clientHeight);
}

/**
 * Shows the end of the chat and stays there while it is still taking shape (pictures, previews, saved text arriving),
 * until the person moves it themselves. Returns what stops it.
 */
function holdAtEnd(root: HTMLElement, body: HTMLElement, space: () => HTMLElement | null): () => void {
  const pin = () => root.scrollTo({ top: endOfTranscript(root, space()), behavior: 'instant' });
  const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  let timer = 0;
  // A long chat can fill in many seconds after it opens, so the wait starts again every time it grows.
  const observer = new ResizeObserver(() => { pin(); window.clearTimeout(timer); timer = window.setTimeout(stop, 20_000); });
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const move of moves) root.removeEventListener(move, stop);
  };
  timer = window.setTimeout(stop, 20_000);
  for (const move of moves) root.addEventListener(move, stop, { passive: true });
  observer.observe(body);
  observer.observe(root);
  pin();
  return stop;
}

export function SwarmMessageLog({ compact, incognito = false, chromeless = false }: SwarmMessageLogProps) {
  const { messages, sessionId, sessionRestoring, loading, animatingId, pendingReply, swarmNegotiationPhase, swarmTodos, terminalRun, setPrompt, branchChat, deleteTurn, updateFeatureOutput, retryStoppedBuild, retryWithFullPower, heavyBuildActive, heavyAssistantId } =
    useTerminalChat();
  const [rollbackId, setRollbackId] = useState<string | null>(null);
  const workspaceRepo = useProjectWorkspaceStore((s) => s.repo);
  const workspaceCommitSha = useProjectWorkspaceStore((s) => s.commitSha);
  const workspaceRollbackBuffer = useProjectWorkspaceStore((s) => s.previousFiles);
  const terminalSkinRaw = useThemeStore((s) => s.terminalSkin);
  const terminalFullscreenRaw = useThemeStore((s) => s.terminalFullscreen);
  const setTerminalFullscreen = useThemeStore((s) => s.setTerminalFullscreen);
  const profile = useAppStore((s) => s.profile);
  const hydrated = useHydrated();
  const terminalSkin = hydrated ? terminalSkinRaw : 'dark';
  const terminalFullscreen = hydrated && terminalFullscreenRaw;
  const storeIncognitoRaw = usePrivacyStore((s) => s.incognito);
  const storeIncognito = hydrated && storeIncognitoRaw;
  const isIncognito = incognito || storeIncognito;
  const { setShowJumpToLatest, registerScrollToFirst, registerScrollToLatest } = useTerminalScroll();
  const transcriptRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingPromptId = useRef<string | null>(null);
  const anchoredPromptId = useRef<string | null>(null);
  const turnSpaceRef = useRef<HTMLDivElement>(null);
  const jumpHandledRef = useRef<string | null>(null);
  // The chat already brought into view, the prompt it was opened with, and what is holding it at its end.
  const openedChatRef = useRef<string | null>(null);
  const openedPromptId = useRef<string | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  useEffect(() => () => releaseRef.current?.(), []);
  const [searchHit, setSearchHit] = useState<string | null>(null);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  // The marker shows which message was jumped to, then gets out of the way.
  useEffect(() => {
    if (!searchHit) return;
    const timer = window.setTimeout(() => setSearchHit(null), 2500);
    return () => window.clearTimeout(timer);
  }, [searchHit]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const body = transcriptRef.current;
    const root = transcriptScrollRoot(body);
    releaseRef.current?.();
    if (!body || root === document.documentElement) {
      root.scrollTo({ top: root.scrollHeight, behavior });
      return;
    }
    // A glide stops short of a chat that is still growing, so this goes straight there and stays.
    releaseRef.current = holdAtEnd(root, body, () => turnSpaceRef.current);
  }, []);

  useEffect(() => {
    registerScrollToLatest(scrollToBottom);
  }, [registerScrollToLatest, scrollToBottom]);

  // The newest exchange keeps a screen of room below its prompt. The prompt can then stay at the top while
  // the answer is written, and nothing moves when progress lines fold away or a visual replaces plain text.
  const reserveTurnSpace = useCallback(() => {
    const space = turnSpaceRef.current;
    if (!space) return;
    const root = transcriptScrollRoot(transcriptRef.current);
    const prompt = anchoredPromptId.current ? messageRefs.current[anchoredPromptId.current] : null;
    if (!prompt || root === document.documentElement) {
      space.style.height = '0px';
      return;
    }
    const most = root.clientHeight;
    space.style.height = `${most}px`;
    const promptTop = root.scrollTop + prompt.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientTop;
    const excess = root.scrollHeight - (promptTop - 18 + root.clientHeight);
    space.style.height = `${Math.min(most, Math.max(0, most - excess))}px`;
  }, []);

  useEffect(() => {
    const body = transcriptRef.current;
    if (!body) return;
    const root = transcriptScrollRoot(body);
    const scrollTarget = root === document.documentElement ? document : root;
    const sync = () => {
      setShowJumpToLatest(endOfTranscript(root, turnSpaceRef.current) - root.scrollTop >= 140);
    };
    const observer = new ResizeObserver(() => { reserveTurnSpace(); sync(); });
    observer.observe(body);
    if (root !== document.documentElement) observer.observe(root);
    scrollTarget.addEventListener('scroll', sync, { passive: true });
    sync();
    return () => {
      observer.disconnect();
      scrollTarget.removeEventListener('scroll', sync);
    };
  }, [setShowJumpToLatest, reserveTurnSpace]);

  const visibleMessages = useMemo(
    () => messages.filter((m) => !(m.role === 'system' && m.agent)),
    [messages]
  );
  // Streaming updates arrive in small batches. Transcript paint is intentionally
  // non-urgent so typing, stop controls, menus, and scrolling remain responsive.
  const transcript = useMemo(() => ({ sessionId, messages: visibleMessages }), [sessionId, visibleMessages]);
  const deferredTranscript = useDeferredValue(transcript);
  // A conversation reset or switch must clear the previous transcript immediately.
  const renderedMessages = deferredTranscript.sessionId === sessionId
    && deferredTranscript.messages[0]?.id === visibleMessages[0]?.id
    ? deferredTranscript.messages
    : visibleMessages;

  const latestPromptId = visibleMessages[visibleMessages.findLastIndex(message => message.role === 'user')]?.id;
  const renderedPromptId = renderedMessages[renderedMessages.findLastIndex(message => message.role === 'user')]?.id;
  // A chat that is opened or come back to starts at its very end, whether or not its work is still running.
  useLayoutEffect(() => {
    if (sessionRestoring || openedChatRef.current === sessionId) return;
    openedChatRef.current = sessionId;
    releaseRef.current?.();
    // The chat that was left must not lend this one its place or its blank room.
    anchoredPromptId.current = null;
    pendingPromptId.current = null;
    openedPromptId.current = latestPromptId ?? null;
    if (turnSpaceRef.current) turnSpaceRef.current.style.height = '0px';
    const body = transcriptRef.current;
    const root = transcriptScrollRoot(body);
    if (!body || !renderedMessages.length || root === document.documentElement) return;
    // A search or notification that points at an earlier message keeps its place.
    const jumpId = loadWorkspaceSession()?.jumpMessageId;
    if (jumpId && jumpId !== jumpHandledRef.current && isEarlierThanLatestTurn(visibleMessages, jumpId)) return;
    releaseRef.current = holdAtEnd(root, body, () => turnSpaceRef.current);
  }, [sessionId, sessionRestoring, renderedMessages.length, latestPromptId]);

  useLayoutEffect(() => {
    // Loading can commit before the deferred transcript. Wait until its user
    // bubble is mounted, and anchor once even if the reply arrives in one chunk.
    if (loading && !sessionRestoring && latestPromptId && latestPromptId !== anchoredPromptId.current
      && latestPromptId !== openedPromptId.current) {
      pendingPromptId.current = latestPromptId;
    }
    if (!renderedPromptId || pendingPromptId.current !== renderedPromptId || latestPromptId !== renderedPromptId) return;
    const prompt = messageRefs.current[renderedPromptId];
    if (!prompt) return;
    const root = transcriptScrollRoot(transcriptRef.current);
    anchoredPromptId.current = renderedPromptId;
    pendingPromptId.current = null;
    releaseRef.current?.();
    reserveTurnSpace();
    scrollToMessage(root, prompt, 'auto');
  }, [loading, sessionRestoring, latestPromptId, renderedPromptId, reserveTurnSpace]);

  useEffect(() => {
    const jumpId = loadWorkspaceSession()?.jumpMessageId;
    const target = jumpId && messageRefs.current[jumpId];
    if (!jumpId || !target || jumpHandledRef.current === jumpId) return;
    jumpHandledRef.current = jumpId;
    // Opening a chat names its last message, which is where it already is: centring it left the chat half way up.
    if (!isEarlierThanLatestTurn(visibleMessages, jumpId)) return;
    releaseRef.current?.();
    const root = transcriptScrollRoot(transcriptRef.current);
    scrollToMessage(root, target, 'smooth', Math.max(18, (root.clientHeight - target.offsetHeight) / 2));
    setSearchHit(jumpId);
  }, [renderedMessages.length, sessionId]);


  const promptByAssistantId = useMemo(() => {
    const prompts = new Map<string, string>();
    let latestUserPrompt = '';
    for (const message of visibleMessages) {
      if (message.role === 'user') latestUserPrompt = message.content;
      if (message.role === 'assistant') prompts.set(message.id, latestUserPrompt);
    }
    return prompts;
  }, [visibleMessages]);

  const chatTurns = useMemo(() => buildChatTurns(renderedMessages), [renderedMessages]);
  const chatTurnIds = useMemo(() => chatTurns.map((turn) => turn.id), [chatTurns]);
  const chatTurnIdsKey = chatTurnIds.join('|');
  const firstTurnId = chatTurnIds[0] ?? null;

  const scrollToFirst = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const root = transcriptScrollRoot(transcriptRef.current);
    const first = firstTurnId && messageRefs.current[firstTurnId];
    if (first) scrollToMessage(root, first, behavior);
    else root.scrollTo({ top: 0, behavior });
  }, [firstTurnId]);

  useEffect(() => {
    registerScrollToFirst(scrollToFirst);
  }, [registerScrollToFirst, scrollToFirst]);

  // Read-position selection uses the real rendered anchors. A binary search
  // avoids expensive per-scroll observer registrations and is stable in both directions.
  useEffect(() => {
    const ids = chatTurnIdsKey ? chatTurnIdsKey.split('|') : [];
    if (!ids.length) {
      setActiveTurnId(null);
      return;
    }
    const root = transcriptScrollRoot(transcriptRef.current);
    let frame = 0;
    const sync = () => {
      frame = 0;
      const bounds = root === document.documentElement
        ? { top: 0, height: window.innerHeight }
        : root.getBoundingClientRect();
      const threshold = bounds.top + Math.min(180, bounds.height * 0.3);
      let lo = 0;
      let hi = ids.length - 1;
      let candidate = 0;
      // Every id maps to a mounted message div, including assistant replies.
      while (lo <= hi) {
        const middle = (lo + hi) >> 1;
        const element = messageRefs.current[ids[middle]];
        if (!element) break;
        if (element.getBoundingClientRect().top <= threshold) {
          candidate = middle;
          lo = middle + 1;
        } else {
          hi = middle - 1;
        }
      }
      const next = ids[candidate];
      setActiveTurnId(previous => previous === next ? previous : next);
    };
    const requestSync = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    requestSync();
    const scrollTarget = root === document.documentElement ? document : root;
    scrollTarget.addEventListener('scroll', requestSync, { passive: true });
    window.addEventListener('resize', requestSync);
    return () => {
      scrollTarget.removeEventListener('scroll', requestSync);
      window.removeEventListener('resize', requestSync);
      if (frame) cancelAnimationFrame(frame);
    };
    // A newly completed message changes ids; token streams update existing
    // contents but never trigger re-registration or unexpected auto-navigation.
  }, [chatTurnIdsKey, sessionId]);

  function jumpToTurn(turnId: string) {
    const turn = messageRefs.current[turnId];
    if (turn) scrollToMessage(transcriptScrollRoot(transcriptRef.current), turn, 'smooth');
    setSearchHit(turnId);
    setActiveTurnId(turnId);
  }

  const lastUserText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') return messages[i].content;
    }
    return '';
  }, [messages]);

  // Only work that is really running counts; words such as “create” in a message start nothing.

  const codeBuildActive =
    heavyBuildActive ||
    swarmTodos.length > 0 ||
    swarmNegotiationPhase != null;

  const buildPanelMessageId = heavyAssistantId ?? animatingId;

  const researchTodoActive = swarmTodos.some(
    (t) => t.id === 'research' && t.status === 'active'
  );
  const lightResearchWait =
    loading && !heavyBuildActive && promptWantsLiveResearch(lastUserText);
  const showResearchPages = lightResearchWait || researchTodoActive;

  return (
    <>
      <div
        className={cn(
          'xv-terminal-window relative w-full min-w-0',
          // Chromeless means the workspace shell already supplies the frame, the skin
          // and the scanline overlay. Repeating them here would draw a card inside a
          // card and stack the overlay twice.
          chromeless
            ? 'xv-terminal-window--flush'
            : [
                'rounded-xl border',
                compact ? 'xv-terminal-window--compact' : 'xv-terminal-window--scrolling',
                isIncognito
                  ? 'terminal-skin-dark border-white/15 bg-[#3a3a40]/80 backdrop-blur-md'
                  : `terminal-skin-${terminalSkin}`,
                !isIncognito && (terminalSkin === 'dark' || terminalSkin === 'amoled') ? 'scanlines' : '',
              ]
        )}
      >
        {/* Window chrome. The pane's own surface, not the page card's — a terminal
            whose title bar is tinted by the page reads as a widget rather than as a
            console, which is the substance of the "doesn't look like a terminal"
            complaint this replaces. */}
        {chromeless ? null : (
        <div className="xv-terminal-header" data-testid="terminal-identity-header">
          <div className="xv-workspace-identity-cluster">
            <WorkspaceIdentityMenu incognito={isIncognito} />
            <span className="xv-term-lights" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>

          {isIncognito ? (
            <span className="xv-term-badge">Private · not saved</span>
          ) : (
            <div className="xv-terminal-header-tools flex items-center gap-1 shrink-0">
              <WorkspaceLauncher control="project" />
              <WorkspacePeopleControls />
              <WorkspaceLauncher control="visibility" />
              <TerminalSkinPicker />
              <button
                type="button"
                onClick={() => setTerminalFullscreen(!terminalFullscreen)}
                className="xv-term-iconbtn"
                title={terminalFullscreen ? 'Exit fullscreen' : 'Fullscreen terminal'}
                aria-label={terminalFullscreen ? 'Exit fullscreen' : 'Fullscreen terminal'}
              >
                {terminalFullscreen ? (
                  <AnimatedIcon icon={MinimizeIcon} size={14} />
                ) : (
                  <AnimatedIcon icon={ExpandIcon} size={14} />
                )}
              </button>
            </div>
          )}
        </div>
        )}

        <div
          ref={transcriptRef}
          className={cn(
            'xv-terminal-body space-y-3 font-coding text-[13px]',
            conversationStyles.scope,
            chromeless ? 'xv-terminal-body--flush' : 'px-4 py-3 overflow-visible rounded-b-xl'
          )}
        >
          {messages.length === 0 && sessionRestoring && (
            <div className="xv-term-empty" role="status" aria-live="polite" data-testid="terminal-restoring">
              <p className="xv-term-emptyline">
                <span className="xv-term-prompt" aria-hidden="true">
                  xroga<span className="xv-term-at">@</span>swarm
                  <span className="xv-term-sep">:</span>
                  <span className="xv-term-cwd">~</span>
                  <span className="xv-term-sigil">$</span>
                </span>
                <span className="xv-term-hint">Restoring the latest verified terminal state…</span>
              </p>
            </div>
          )}
          {messages.length === 0 && !loading && !sessionRestoring && (
            /* Left-aligned on a real prompt line with a live caret, rather than the
               centred grey sentence this replaces — a console's resting state is a
               cursor waiting at column one, and centring it read as placeholder text
               in an empty box. */
            <div className="xv-term-empty">
              <p className="xv-term-emptyline">
                <span className="xv-term-prompt" aria-hidden="true">
                  xroga
                  <span className="xv-term-at">@</span>
                  swarm
                  <span className="xv-term-sep">:</span>
                  <span className="xv-term-cwd">~</span>
                  <span className="xv-term-sigil">$</span>
                </span>
                <span className="xv-term-hint">
                  {isIncognito
                    ? 'Start a temporary chat — questions & conversation only…'
                    : 'Ask Xroga to build or change your product…'}
                </span>
                <span className="xv-term-caret" aria-hidden="true" />
              </p>
            </div>
          )}

          {renderedMessages.map((msg) => {
            const featureType = (msg.featureOutput as { type?: string } | undefined)?.type;
            const isRenderedFeature = Boolean(msg.featureOutput && featureType !== 'image' && featureType !== 'chat');
            if (msg.role === 'assistant') allowSaved(msg.pictureUrls);
            const messagePrompt = promptByAssistantId.get(msg.id) || lastUserText;
            const suppressGreetingActivity = isQuickConversationPrompt(messagePrompt);
            const discoveryBlock = msg.role === 'assistant' && (!isRenderedFeature || featureType === 'xroga.output') && !(msg.id === animatingId && loading)
              ? webSourcesToRichResults(msg.webSources, msg.id, messagePrompt) : null;

            const taskControls = <>
                        {msg.buildStopped ? (
                          <StoppedBuildResumeCard
                            meta={{
                              originalPrompt: msg.originalBuildPrompt || lastUserText,
                              githubRepoName: msg.githubRepoName,
                              todos: msg.stoppedTodos,
                              phase: msg.stoppedPhase,
                              activityLog: msg.stoppedActivityLog,
                            }}
                            onRetry={() => void retryStoppedBuild(msg.id)}
                          />
                        ) : null}
                        {msg.capacityUnavailable ? (
                          <CapacityUnavailableCard
                            meta={msg.capacityUnavailable}
                            onUseFullPower={() => retryWithFullPower(msg.id)}
                          />
                        ) : null}
                        {msg.updateTrail ? (
                          <UpdateFileTrail
                            headline={msg.updateTrail.headline}
                            changes={msg.updateTrail.changes}
                            files={msg.updateTrail.files}
                            statusLine={msg.updateTrail.statusLine}
                            rollingBack={rollbackId === msg.id}
                            onRollback={
                              msg.updateTrail.previousFiles?.length &&
                              msg.updateTrail.githubRepoName?.includes('/') &&
                              workspaceCommitSha &&
                              workspaceRepo === msg.updateTrail.githubRepoName &&
                              rollbackSnapshotsEqual(
                                msg.updateTrail.previousFiles,
                                workspaceRollbackBuffer,
                              )
                                ? () => {
                                    void (async () => {
                                      const trail = msg.updateTrail!;
                                      const workspace = useProjectWorkspaceStore.getState();
                                      setRollbackId(msg.id);
                                      try {
                                        const result = await rollbackProjectUpdate({
                                          repo: trail.githubRepoName!,
                                          branch: trail.githubBranch || workspace.branch || 'main',
                                          previousFiles: trail.previousFiles!,
                                          fileTrail: trail.files,
                                          expectedHeadSha: workspaceCommitSha,
                                          redeploy: Boolean(workspace.deployUrl),
                                        });

                                        if (result.deployVerified) {
                                          toast.success(
                                            'Undo complete — GitHub and live site restored',
                                          );
                                        } else {
                                          toast.success('Undo complete on GitHub');
                                        }
                                        if (result.warning) {
                                          toast(result.warning, { icon: <TriangleAlert className="h-4 w-4" aria-hidden="true" /> });
                                        }
                                      } catch (err) {
                                        toast.error((err as Error).message || 'Undo failed');
                                      } finally {
                                        setRollbackId(null);
                                      }
                                    })();
                                  }
                                : undefined
                            }
                          />
                        ) : null}
            </>;
            const nativeAnswer = msg.role === 'assistant' ? readNativeWorkspaceAnswer(msg.featureOutput) : undefined;
            const nativeProse = nativeAnswer?.text ?? (msg.role === 'assistant' ? readNativeWorkspaceProse(msg.featureOutput) : undefined);
            const nativeShare = nativeProse && (nativeAnswer?.program || msg.webSources?.length || nativeAnswer?.documentDownload)
              ? buildNativeOpenUiShare(nativeProse, nativeAnswer?.program ?? '', msg.webSources, nativeAnswer?.documentDownload) : undefined;
            const nativeCopy = nativeProse ? appendCitationReferences(nativeProse, msg.webSources) : undefined;
            const answerBody = nativeAnswer ? (
              <ChatErrorBoundary>
                <NativeWorkspaceAnswer answer={nativeAnswer} sources={msg.webSources} />
              </ChatErrorBoundary>
            ) : (
                        <ResponseExperienceGate message={msg} streaming={msg.id === animatingId && loading} workspace={Boolean(msg.executionActivity?.some((row) => row.id.includes('computer-step')))}>
                        <ResponseSourceScope>
                        {isRenderedFeature ? (
                          <ChatErrorBoundary>
                            <FeatureOutputView
                              output={msg.featureOutput}
                              sources={msg.webSources}
                              discoveryBlock={discoveryBlock}
                              messageId={msg.id}
                              onDelete={() => deleteTurn(msg.id)}
                              onPreviewUpdate={updateFeatureOutput}
                            />
                          </ChatErrorBoundary>
                        ) : heavyBuildActive &&
                          msg.id === buildPanelMessageId &&
                          !msg.content?.trim() &&
                          (msg.featureOutput || swarmTodos.length > 0) ? null : msg.updateTrail &&
                          !msg.content?.trim() ? null : showResearchPages &&
                          msg.id === (buildPanelMessageId ?? animatingId) &&
                          loading &&
                          !msg.content?.trim() ? null : (
                          <ModernResponseText
                            sources={msg.webSources}
                            afterIntro={discoveryBlock ? <Suspense fallback={null}><XrogaRichResultsView block={discoveryBlock} sourcePreviews={msg.webSources} /></Suspense> : undefined}
                            content={
                              msg.content?.trim()
                                ? msg.content
                                : featureType === 'chat' && typeof (msg.featureOutput as { content?: unknown }).content === 'string'
                                  ? (msg.featureOutput as { content: string }).content
                                : !loading && !msg.featureOutput && !msg.buildStopped && !msg.updateTrail
                                  ? (() => {
                                      // What is really known about an empty reply: still running, or failed with its reason.
                                      const savedState = unfinishedReplyText(msg);
                                      if (savedState) return savedState;
                                      if (!(codeBuildActive || heavyBuildActive)) {
                                        return msg.executionActivity?.some((row) => row.id.includes('computer-step'))
                                          ? interruptedTask() ? 'This task was cut off when the page closed. It goes on by itself from here as soon as your computer answers.' : 'This task was cut off when the page closed. The steps above are what ran.'
                                          : 'This turn ended without an AI response.';
                                      }
                                      // Keep update recovery copy separate from greenfield build recovery.
                                      const updateAsk =
                                        /\b(update|patch|fix|edit|change|toggle|night\s*\/\s*day|night\/day|theme\s*toggle|dark\s*mode)\b/i.test(
                                          lastUserText
                                        ) &&
                                        !/\b(build|create|make|generate|scaffold)\b[\s\S]{0,80}\b(website|landing|site|page|app|dashboard|chatbot)\b/i.test(
                                          lastUserText
                                        );
                                      return updateAsk
                                        ? 'No preview was delivered for this update. Send again — we patch your selected GitHub project files, not a brand-new site.'
                                        : 'No preview was delivered for this build. Send again — we will generate a real preview for your selected repo (or sandbox if push fails).';
                                    })()
                                  : msg.content
                            }
                            streaming={msg.id === animatingId && loading}
                          />
                        )}
                        {msg.webSources && msg.webSources.length > 0 && !showsSourcesInline(msg.content) ? (
                          <ResponseSources sources={msg.webSources} />
                        ) : null}
                        </ResponseSourceScope>
                        </ResponseExperienceGate>
            );
            // Item details can show the searched pages that mention the item.
            const answer = <AnswerSourcesContext.Provider value={msg.webSources ?? []}>{answerBody}</AnswerSourcesContext.Provider>;
            const currentTurn = loading && msg.id === (buildPanelMessageId ?? animatingId);
            const operationRows = conversationActivityV2(currentTurn
              ? mergeActivitySnapshots(msg.executionActivity, coalesceActivity(terminalRun.events))
              : msg.executionActivity);
            const showPending = currentTurn && (!suppressGreetingActivity || operationRows.length > 0);
            const work = msg.role === 'assistant' && (showPending || operationRows.length > 0) ? (
              <TerminalLiveActivity
                memoryKey={`turn:${msg.id}`}
                activity={operationRows}
                run={currentTurn ? terminalRun : undefined}
                pending={showPending}
                todos={currentTurn ? swarmTodos : undefined}
                pendingReply={currentTurn && pendingReply?.messageId === msg.id ? pendingReply.kind : undefined}
              />
            ) : undefined;

            return (
              <div
                key={msg.id}
                ref={(el) => { messageRefs.current[msg.id] = el; }}
                data-turn-id={msg.role === 'user' || msg.role === 'assistant' ? msg.id : undefined}
                className={cn(
                  'xv-terminal-turn group flex gap-2',
                  chromeless && msg.role === 'assistant' && 'box-border ps-[18px]',
                  msg.role === 'user' ? 'flex-row-reverse' : 'flex-row',
                  msg.role === 'system' && 'justify-center',
                  searchHit === msg.id && 'ring-1 ring-[#006aff]/40 rounded-lg'
                )}
              >
                {msg.role === 'user' && msg.content === CARRY_ON ? (
                  <p className="w-full py-0.5 text-center text-xs text-[var(--muted)]">Went on by itself after it was cut off</p>
                ) : msg.role !== 'system' ? (
                  <ConversationTurnV2 role={msg.role} content={msg.content}
                    message={msg}
                    attachedFiles={msg.attachedFiles}
                    // A build says for itself when it ended; its message only handed it over.
                    stamp={msg.role === 'assistant' && buildIdsIn([msg]).length ? undefined : messageStamp(msg, currentTurn)}
                    madeFiles={msg.madeFiles}
                    onEdit={msg.role === 'user' ? () => {
                      setPrompt(msg.content);
                      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message Xroga"]')?.focus());
                    } : undefined}
                    onBranch={!incognito && !loading ? () => void branchChat(msg.id) : undefined}
                    richResponse={nativeShare}
                    copyContent={nativeCopy ?? responseTextV2(msg) ?? [publicAnswerText(msg.content), shareableDocumentText(msg.featureOutput)].filter(Boolean).join('\n\n')}
                    prompt={promptByAssistantId.get(msg.id)}
                    streaming={msg.id === animatingId && loading}
                    controls={msg.buildStopped || msg.capacityUnavailable || msg.updateTrail || (currentTurn && openInteractionsForTurn(terminalRun.events, msg.content).length) ? <>{msg.buildStopped || msg.capacityUnavailable || msg.updateTrail ? taskControls : null}{currentTurn ? <RequiredInteractionCards interactions={openInteractionsForTurn(terminalRun.events, msg.content)} /> : null}</> : undefined}
                    activity={work}>
                    {msg.role === 'assistant' ? answer : null}
                  </ConversationTurnV2>
                ) : (
                  <div className={cn('min-w-0 w-full max-w-full', AGENT_STYLES[msg.agent ?? ''] ?? 'text-[var(--muted)] text-center')}>
                    <p className="py-0.5 text-xs xv-swarm-agent-line">{msg.content}</p>
                  </div>
                )}
              </div>
            );
          })}
          <div ref={turnSpaceRef} data-turn-space aria-hidden="true" className="!m-0" style={{ overflowAnchor: 'none' }} />
        </div>

      </div>
      {!isIncognito && (
        <ChatTurnRail
          key={sessionId}
          conversationKey={`${profile?.id ?? 'guest'}:${sessionId}`}
          turns={chatTurns}
          activeId={activeTurnId && chatTurnIds.includes(activeTurnId) ? activeTurnId : null}
          onJump={jumpToTurn}
        />
      )}
    </>
  );
}
