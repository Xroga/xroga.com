'use client';

import { SwarmMessageLog } from '@/components/terminal/SwarmMessageLog';
import { DevWorkspacePanel } from '@/components/terminal/DevWorkspacePanel';
import UpdateNotice from '@/components/workspace/UpdateNotice';
import { TerminalSkinPicker } from '@/components/terminal/TerminalSkinPicker';
import { WorkspaceLauncher } from '@/components/terminal/WorkspaceLauncher';
import { WorkspacePeopleControls } from '@/components/terminal/WorkspacePeopleControls';
import { WorkforcePanel } from '@/components/workforce/WorkspacePanel';
import { TeamThread } from '@/components/workforce/TeamThread';
import { useTeamThread } from '@/components/workforce/threadStore';
import {
  useThemeStore,
  WORKSPACE_MAX_WIDTH,
  WORKSPACE_MIN_WIDTH,
} from '@/store/useThemeStore';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useProjectWorkspaceStore } from '@/store/useProjectWorkspaceStore';
import { useTerminalChat } from '@/context/TerminalChatContext';
import { usePrivacyStore } from '@/store/usePrivacyStore';
import { useHydrated } from '@/hooks/useHydrated';
import { WorkspaceIdentityMenu } from '@/components/terminal/WorkspaceIdentityMenu';
import { WorkspaceConversationMenu } from '@/components/terminal/WorkspaceConversationMenu';
import { AnimatedIcon } from '@/components/icons/animated/AnimatedIcon';
import { ExpandIcon } from '@/components/icons/animated/ExpandIcon';
import { MinimizeIcon } from '@/components/icons/animated/MinimizeIcon';
import { markFreshTerminalIntent } from '@/lib/repoContext';
import { BillingSuccessExperience } from '@/components/billing/BillingSuccessExperience';
import startStyles from './WorkspaceNewTerminal.module.css';
import scrollPolish from './WorkspaceScrollPolish.module.css';
import { RepoContextBar } from '@/components/terminal/RepoContextBar';


/**
 * The workspace, as one desktop application window.
 *
 * It used to be two independent rounded cards sitting on a scrolling page — a terminal
 * card and, when opened, a workspace card beside it — which is why opening the workspace
 * read as "a second panel appeared" rather than "the window split". Worse, the page was
 * the scrolling surface, so a long transcript pushed the terminal card past the viewport
 * and the whole thing lost its inset and its rounded corners: it became a square.
 *
 * Now there is a single shell. One radius, one hairline border, one title bar, and two
 * internal panes divided by a hairline. The shell is exactly the height of its stage and
 * never scrolls; the terminal pane scrolls inside it, so the corners survive at every
 * scroll offset. Opening the workspace animates the body's grid columns rather than
 * mounting a card next to it.
 */
export function DashboardView({ browserOperator }: { browserOperator?: ReactNode }) {
  const hydrated = useHydrated();
  const { messages, startNewChat, loading, sessionRestoring } = useTerminalChat();
  const fullscreen = useThemeStore((s) => s.terminalFullscreen);
  const setTerminalFullscreen = useThemeStore((s) => s.setTerminalFullscreen);
  const workspaceOpenRaw = useProjectWorkspaceStore((s) => s.workspaceOpen);
  const activeProject = useProjectWorkspaceStore((s) => s.activeProjectContext);
  const setWorkspaceOpen = useProjectWorkspaceStore((s) => s.setWorkspaceOpen);
  const workspaceOpen = hydrated && workspaceOpenRaw;
  const incognitoRaw = usePrivacyStore((s) => s.incognito);
  const incognito = hydrated && incognitoRaw;
  const paneRef = useRef<HTMLDivElement>(null);
  const [transcriptScrolled, setTranscriptScrolled] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const workspaceWidth = useThemeStore((s) => s.workspaceWidth);
  const setWorkspaceWidth = useThemeStore((s) => s.setWorkspaceWidth);
  const freshSideChatHandled = useRef(false);

  useEffect(() => {
    if (!hydrated || freshSideChatHandled.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;
    freshSideChatHandled.current = true;
    markFreshTerminalIntent();
    setWorkspaceOpen(false);
    startNewChat();
    url.searchParams.delete('new');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, [hydrated, setWorkspaceOpen, startNewChat]);

  // The extension's Connect button brings an open Workspace to its empty page without a reload.
  useEffect(() => {
    const home = () => {
      markFreshTerminalIntent();
      setWorkspaceOpen(false);
      startNewChat();
    };
    window.addEventListener('xroga:workspace-home', home);
    return () => window.removeEventListener('xroga:workspace-home', home);
  }, [setWorkspaceOpen, startNewChat]);

  /**
   * Drag the split to any width.
   *
   * The width is stored as a share of the shell rather than in pixels, so the drag
   * converts the pointer's position into one: the panel's edge is wherever the
   * pointer is, expressed as the remaining fraction of the body. That keeps the split
   * where the user put it when the sidebar opens or the window resizes, which a pixel
   * width would not — it would keep its size and eat the terminal instead.
   *
   * Clamping lives in the store's setter, so the keyboard path below gets the same
   * bounds without repeating them.
   */
  function startWorkspaceResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const body = bodyRef.current;
    if (!body) return;
    document.body.classList.add('xv-workspace-resizing');

    function onMove(ev: PointerEvent) {
      const rect = body!.getBoundingClientRect();
      if (rect.width <= 0) return;
      setWorkspaceWidth(((rect.right - ev.clientX) / rect.width) * 100);
    }
    function onUp() {
      document.body.classList.remove('xv-workspace-resizing');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    }
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp, { once: true });
    document.addEventListener('pointercancel', onUp, { once: true });
  }

  /* A separator that only responds to a pointer is unusable without one. Arrows move
     the split, Home and End take it to its bounds. */
  function onWorkspaceResizeKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 8 : 2;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setWorkspaceWidth(workspaceWidth + step);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setWorkspaceWidth(workspaceWidth - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setWorkspaceWidth(WORKSPACE_MIN_WIDTH);
    } else if (e.key === 'End') {
      e.preventDefault();
      setWorkspaceWidth(WORKSPACE_MAX_WIDTH);
    }
  }
  /* The same source the terminal window has always used. `AppShell` keeps this in step
     with the page theme while the user is letting it track; deriving it from the theme
     here instead would silently override a skin the user picked by hand. */
  const terminalSkinRaw = useThemeStore((s) => s.terminalSkin);
  const skin = hydrated ? terminalSkinRaw : 'dark';

  useEffect(() => {
    document.body.classList.toggle('xv-terminal-fullscreen-active', fullscreen);
    return () => document.body.classList.remove('xv-terminal-fullscreen-active');
  }, [fullscreen]);

  useEffect(() => {
    useThemeStore.getState().setBrowserPanelOpen(false);
  }, []);

  // The toolbar is already fixed above the transcript. Fade only its shadow
  // as the actual workspace conversation moves beneath it.
  useEffect(() => {
    const scroller = paneRef.current?.querySelector<HTMLElement>('.xv-terminal-scroll');
    if (!scroller) return;
    const sync = () => {
      const scrolled = scroller.scrollTop > 2;
      setTranscriptScrolled(current => current === scrolled ? current : scrolled);
    };
    sync();
    scroller.addEventListener('scroll', sync, { passive: true });
    return () => scroller.removeEventListener('scroll', sync);
  }, [messages.length, workspaceOpen]);

  /**
   * Keep the composer over the terminal pane, and only the terminal pane.
   *
   * The composer is fixed to the viewport — it has to be, so the software keyboard can
   * push it up — but it belongs to the terminal, not to the window. Measuring is not
   * laziness here: the split is a `1.4fr / minmax(360px, 1fr)` grid that animates, so
   * the pane's edge is a computed value that changes over 280ms. Re-deriving that in
   * CSS on a different element would be a second copy of the layout rule, free to
   * drift from the real one. This reads the edge that actually exists.
   */
  useEffect(() => {
    const pane = paneRef.current;
    const shell = shellRef.current;
    if (!pane || !shell) return;
    const root = document.documentElement;
    const sync = () => {
      // On a narrow screen an open workspace takes the whole shell and the terminal
      // pane is display:none — a zero-width rect. Falling back to the shell keeps the
      // composer spanning the window instead of collapsing to a sliver.
      const paneBox = pane.getBoundingClientRect();
      const shellBox = shell.getBoundingClientRect();
      const box = paneBox.width > 0 ? paneBox : shellBox;
      root.style.setProperty('--xv-pane-left', `${Math.round(box.left)}px`);
      root.style.setProperty('--xv-pane-right', `${Math.round(window.innerWidth - box.right)}px`);
      root.style.setProperty('--xv-pane-top', `${Math.round(box.top)}px`);
      root.style.setProperty('--xv-pane-bottom', `${Math.round(window.innerHeight - box.bottom)}px`);
      root.style.setProperty('--xv-shell-left', `${Math.round(shellBox.left)}px`);
      root.style.setProperty('--xv-shell-right', `${Math.round(window.innerWidth - shellBox.right)}px`);
      root.style.setProperty('--xv-shell-top', `${Math.round(shellBox.top)}px`);
      root.style.setProperty('--xv-shell-bottom', `${Math.round(window.innerHeight - shellBox.bottom)}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(pane);
    observer.observe(shell);
    window.addEventListener('resize', sync);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
      root.style.removeProperty('--xv-pane-left');
      root.style.removeProperty('--xv-pane-right');
      root.style.removeProperty('--xv-pane-top');
      root.style.removeProperty('--xv-pane-bottom');
      root.style.removeProperty('--xv-shell-left');
      root.style.removeProperty('--xv-shell-right');
      root.style.removeProperty('--xv-shell-top');
      root.style.removeProperty('--xv-shell-bottom');
    };
  }, [workspaceOpen, fullscreen]);

  /* The banner and the greeting live at the top of the transcript rather than above the
     shell. Anything placed outside would push the window down and shrink it on every
     render, and the greeting is transient content — it belongs where it can scroll away. */
  /*
   * An empty transcript has nothing to scroll, and says so.
   *
   * The pane reserves the composer's height as bottom padding so the last line of a
   * build report never sits behind the chatbar. Before a conversation starts there is
   * no report — just the greeting — and that reservation was enough to push the
   * content a few pixels past the container, which is what put a full-height
   * scrollbar down the side of an empty terminal. `data-conversation` lets the
   * stylesheet drop the reservation and the scrollbar together until there is
   * something to scroll.
   */
  const hasConversation = messages.length > 0;
  // Work asked of AI employees is part of the conversation, so the start screen makes room for it.
  const teamAsked = useTeamThread((state) => state.asked.length > 0);
  const showNewTerminal = hydrated && !teamAsked && !hasConversation && !loading && !sessionRestoring && !workspaceOpen && !incognito;

  const terminalPane = (
    <div
      className={cn('xv-terminal-scroll', !incognito && scrollPolish.transcript)}
      data-testid="terminal-scroll"
      data-conversation={hasConversation ? 'true' : 'false'}
    >
      <SwarmMessageLog chromeless incognito={incognito} />
      {!incognito && <TeamThread />}
    </div>
  );

  return (
    <div className={cn('xv-app-stage', fullscreen && 'xv-app-stage--fullscreen')}>
      <BillingSuccessExperience />
      <div
        className={cn(
          'xv-workspace-shell',
          incognito ? 'terminal-skin-dark xv-workspace-shell--incognito' : `terminal-skin-${skin}`,
          !incognito && (skin === 'dark' || skin === 'amoled') && 'scanlines',
          showNewTerminal && startStyles.window
        )}
        data-conversation={hasConversation ? 'true' : 'false'}
        data-testid="workspace-window"
        ref={shellRef}
      >
        {/* One continuous application toolbar. It sits outside the terminal's scroll
            container on purpose: a title bar that scrolls away with the history is a
            document header, not a window chrome. */}
        <header className={cn("xv-workspace-header", scrollPolish.headerChrome)} data-testid="terminal-identity-header">
          <div className="xv-workspace-identity-cluster" style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            {incognito ? (
              <WorkspaceIdentityMenu incognito />
            ) : (
              <>
                <WorkspaceConversationMenu />
              </>
            )}
          </div>

          {showNewTerminal ? <div className={startStyles.repoStatus}><RepoContextBar compact /></div> : null}

          {incognito ? (
            <div className="xv-workspace-header-tools">
              <span className="xv-term-badge">Private · not saved</span>
              {browserOperator ? <div className={scrollPolish.browserControl}>{browserOperator}</div> : null}
            </div>
          ) : (
            <div className="xv-workspace-header-tools">
              {browserOperator ? <div className={scrollPolish.browserControl}>{browserOperator}</div> : null}
              <WorkspaceLauncher control="project" />
              <WorkforcePanel />
              <WorkspacePeopleControls />
              <WorkspaceLauncher control="visibility" />
              <TerminalSkinPicker />
              <button
                type="button"
                onClick={() => setTerminalFullscreen(!fullscreen)}
                className="xv-term-iconbtn"
                title={fullscreen ? 'Exit fullscreen' : 'Fullscreen terminal'}
                aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen terminal'}
              >
                {fullscreen ? (
                  <AnimatedIcon icon={MinimizeIcon} size={14} />
                ) : (
                  <AnimatedIcon icon={ExpandIcon} size={14} />
                )}
              </button>
            </div>
          )}
        </header>

        <div
          ref={bodyRef}
          className="xv-workspace-body"
          data-workspace-open={workspaceOpen ? 'true' : 'false'}
          style={{ '--xv-workspace-width': `${workspaceWidth}%` } as React.CSSProperties}
        >
          <div className="xv-terminal-panel" ref={paneRef}>
            {terminalPane}
            {hasConversation && (
              <div
                aria-hidden="true"
                className={scrollPolish.transcriptFade}
                data-testid="workspace-transcript-fade"
                data-scrolled={transcriptScrolled ? 'true' : 'false'}
              />
            )}
          </div>
          {/* The split is draggable. Rendered only while the workspace is open, so a
              closed workspace has no invisible grab strip down the middle of the
              terminal. */}
          {workspaceOpen ? (
            <div
              role="separator"
              aria-label="Resize workspace panel"
              aria-orientation="vertical"
              aria-valuemin={WORKSPACE_MIN_WIDTH}
              aria-valuemax={WORKSPACE_MAX_WIDTH}
              aria-valuenow={Math.round(workspaceWidth)}
              tabIndex={0}
              className="xv-workspace-resize"
              onPointerDown={startWorkspaceResize}
              onKeyDown={onWorkspaceResizeKey}
            />
          ) : null}
          {/* Renders nothing while closed. The split itself is animated by the body's
              grid columns, so the terminal still widens and narrows smoothly whether or
              not the panel is in the tree. */}
          <DevWorkspacePanel flush />
          <UpdateNotice />
        </div>
      </div>
    </div>
  );
}
