// The side panel. A view: it draws the worker's events and sends commands; it holds no state a run depends on, and it
// never reads the conversation stores.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { capabilityOf, DEFAULT_SETTINGS, keysStorage, providersStorage, settingsStorage } from '@src/store/settings';
import type { ProviderConfig } from '@src/store/settings';
import type { LivePair, ModelRef, PermissionMode } from '@src/store/types';
import { makePair } from '@src/llm/profiles';
import type { ReasoningEffort } from '@src/llm/catalogue';
import { useStorage } from '@src/ui/hooks';
import { setLanguage, t, useLanguage } from '@src/ui/i18n';
import { applyTheme } from '@src/ui/theme';
import { PanelClient, panelTabId } from './client';
import { automaticWorkspaceConnect } from './automatic-workspace-connect';
import { Composer, pickModel, sameModel } from './Composer';
import type { LauncherItem, ModelChoice, PendingFile } from './Composer';
import { attachmentKind, MAX_FILE, MAX_FILES, MAX_XROGA_FILE, MAX_XROGA_FILES } from '@src/store/attachments';
import { voiceLanguage, voiceSetup, workspaceVoiceSegments } from '@src/ui/voice';
import { transcribeAudio } from '@src/llm/transcribe';
import { newId, putBlob } from '@src/store/conversations';
import { INITIAL, isActive, reduce } from './state';
import { Transcript, finishKind } from './Transcript';
import { HistoryDrawer } from './History';
import { Cards, containsCardNumber } from './Cards';
import { NoticeCard } from './NoticeCard';
import { WhatsNewCard, useWhatsNew } from './WhatsNewCard';
import { RatingCard, ratingMovedOn, useRatingCard } from './RatingCard';
import { TabBar } from './TabBar';
import { NewBuildBar } from './NewBuildBar';
import { QueueList, RunBar } from './RunControls';
import type { MessageKey } from '@src/ui/i18n';
import type { PanelCommand } from '@src/ui/protocol';
import en from '@src/ui/locales/en.json';
import { installTestHook } from './test-hook';
import type { SavedShortcut } from '@src/store/shortcuts';
import { useShortcuts } from '@src/ui/shortcuts';
import { AutoNotice } from '@src/ui/auto-notice';
import { HistoryIcon, LogoMark, NewChatIcon, SettingsIcon } from '@src/ui/icons';
import { websiteUrl } from '@src/ui/links';
import { Plugins } from './Plugins';
import { XROGA_PRODUCT } from '@src/xroga/product';
import { HOLD_KEY } from '@src/extension/page-hold';
import { XROGA_REF } from '@src/xroga/model';
import { WORKSPACE_ENVIRONMENT } from '@src/xroga/workspace';

const NO_PROVIDERS: ProviderConfig[] = [];
const NO_KEYS: Record<string, string> = {};
const PAIR_ERRORS: Record<string, string> = {
  'sign-in': 'Sign in to Xroga in this Chrome profile to connect.',
  unavailable: 'Browser Automation is unavailable in this Workspace release.',
  'extension-id': 'xroga.com does not accept this copy of the extension. Install the current Xroga build, then press Connect.',
  account: 'This Chrome profile is linked to another Xroga account. Switch accounts or use a separate profile.',
  failed: 'Workspace couldn’t connect. Try connecting again.',
  timeout: 'Workspace didn’t respond. Check the Workspace tab for a message.',
};

async function transcribeWorkspaceSegment(audio: Uint8Array, language?: string): Promise<{ text: string; language?: string }> {
  let bytes = '';
  for (let offset = 0; offset < audio.length; offset += 32_768) {
    bytes += String.fromCharCode(...audio.subarray(offset, offset + 32_768));
  }
  const result: { text?: unknown; language?: unknown } | null = await chrome.runtime.sendMessage({
    type: 'xroga.browser.voice.v1',
    base64: btoa(bytes),
    ...(language ? { language } : {}),
  });
  if (typeof result?.text !== 'string' || result.text.length > 16_000) {
    throw new Error('Xroga could not transcribe this recording. Check your Workspace connection.');
  }
  return { text: result.text, language: typeof result.language === 'string' ? result.language : undefined };
}

async function transcribeInWorkspace(audio: Uint8Array, language?: string): Promise<{ text: string; language?: string }> {
  const parts: Array<{ text: string; language?: string }> = [];
  for (const segment of workspaceVoiceSegments(audio)) {
    parts.push(await transcribeWorkspaceSegment(segment, language));
  }
  return { text: parts.map(part => part.text).filter(Boolean).join(' '), language: parts.find(part => part.text)?.language };
}

/** The starters a new conversation offers when no shortcut is pinned: a short label and the text it sends. */
const STARTERS = [
  { label: 'panel.starter.star', text: 'panel.starter.starText' },
  { label: 'panel.starter.summarize', text: 'panel.starter.summarizeText' },
  { label: 'panel.starter.news', text: 'panel.starter.newsText' },
] as const;

/**
 * Brings a conversation's own tab to the front with its panel open. `sidePanel.open` needs the user's gesture, so it is
 * called before any await; the conversation's panel is already enabled on its tabs.
 */
function showTab(tabId: number): void {
  chrome.sidePanel.open({ tabId }).catch(() => undefined);
  void chrome.tabs
    .update(tabId, { active: true })
    .then(tab => (tab ? chrome.windows.update(tab.windowId, { focused: true }) : undefined))
    .catch(() => undefined);
}

/** Saves text as a file from the panel, through an anchor's download. */
function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  useLanguage();
  const settings = useStorage(settingsStorage, DEFAULT_SETTINGS);
  const providers = useStorage(providersStorage, NO_PROVIDERS);
  // The no-model card waits for the providers to be read, so it does not flash while the panel opens.
  const providersRead = useSyncExternalStore(providersStorage.subscribe, () => providersStorage.getSnapshot() !== null);
  const apiKeys = useStorage(keysStorage, NO_KEYS);
  const releaseNotes = useWhatsNew();
  const whatsNew = XROGA_PRODUCT ? null : releaseNotes;
  const [paired, setPaired] = useState(false);
  const [direct, setDirect] = useState(false);
  const [voiceConnected, setVoiceConnected] = useState(false);
  // The Workspace bridge holds the signed-in voice session.
  const voice = XROGA_PRODUCT ? null : voiceSetup(settings, providers, apiKeys);
  const transcribe = XROGA_PRODUCT
    ? voiceConnected
      ? transcribeInWorkspace
      : null
    : voice
      ? (audio: Uint8Array) => {
          client?.send({ type: 'voice-used' });
          return transcribeAudio(voice, audio, { language: voiceLanguage(settings.dictationLanguage) });
        }
      : null;
  const [client, setClient] = useState<PanelClient | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  useEffect(() => {
    if (!XROGA_PRODUCT) return;
    let wasPaired = false;
    const autoConnect = automaticWorkspaceConnect(() => chrome.runtime.sendMessage({ type: 'xroga.browser.connect.v1', automatic: true }));
    const refresh = () =>
      void chrome.runtime.sendMessage({ type: 'xroga.browser.connection.v1' }).then(
        result => {
          if (wasPaired && !result?.paired) void autoConnect.start();
          else void autoConnect.observe(result);
          wasPaired = result?.paired === true;
          setPaired(result?.paired === true);
          setDirect(result?.direct === true);
          setVoiceConnected(result?.voice === true);
          setConnecting(result?.connecting === true);
          if (result?.paired) setConnectionError('');
          else if (typeof result?.failure === 'string')
            setConnectionError(PAIR_ERRORS[result.failure] ?? PAIR_ERRORS.failed);
        },
        () => {
          setPaired(false);
          setVoiceConnected(false);
          setConnecting(false);
        },
      );
    void autoConnect.start().then(refresh);
    refresh();
    // Both sides kept: the visible-only refresh from the operator branch and the auto-connect lifecycle from #971.
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 5_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      autoConnect.close();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  const [state, dispatch] = useReducer(reduce, INITIAL);
  // Mode, model and effort chosen before the first message of a new conversation.
  const [draftMode, setDraftMode] = useState<PermissionMode | null>(null);
  const [draftPair, setDraftPair] = useState<LivePair | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const shortcuts = useShortcuts();
  const [autoNotice, setAutoNotice] = useState(false);
  /** A message held back because it looks like a card number. */
  const [held, setHeld] = useState<string | null>(null);
  /** Tabs picked with @ before the conversation exists; shared with the first message. */
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [followFor, setFollowFor] = useState<string>();
  /** Which tasks' pages are locked against the person's clicks and scrolling, or unlocked by them. */
  const [holds, setHolds] = useState<Record<string, 'locked' | 'open'>>({});
  useEffect(() => {
    const read = () => void chrome.storage.session?.get(HOLD_KEY).then(stored => setHolds((stored[HOLD_KEY] ?? {}) as Record<string, 'locked' | 'open'>), () => undefined);
    read();
    chrome.storage.session?.onChanged.addListener(read);
    return () => chrome.storage.session?.onChanged.removeListener(read);
  }, []);
  const [pendingTabs, setPendingTabs] = useState<Array<{ tabId: number; title: string }>>([]);
  const [confirmNewChat, setConfirmNewChat] = useState(false);
  /** Text to put back into the composer: queued messages returned on Stop, or one taken back to edit. */
  const [draft, setDraft] = useState('');
  /** Files attached to the next message, already in the blob store. */
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(0);
  // Selections arrive from the context menu as quote chips for the next message.
  const [quotes, setQuotes] = useState<Array<{ text: string; url: string; title: string }>>([]);
  const quotesTaken = useRef(0);
  useEffect(() => {
    const fresh = state.selections.slice(quotesTaken.current);
    quotesTaken.current = state.selections.length;
    if (fresh.length) setQuotes(current => [...current, ...fresh]);
  }, [state.selections]);
  // A screenshot of the tab arrives from the worker as a file for the next message.
  const taken = useRef(0);
  useEffect(() => {
    const fresh = state.attached.slice(taken.current);
    taken.current = state.attached.length;
    // Never past the cap, even when a screenshot arrives after other files filled the message.
    if (fresh.length) setFiles(current => [...current, ...fresh].slice(0, XROGA_PRODUCT ? MAX_XROGA_FILES : MAX_FILES));
  }, [state.attached]);
  const clearFiles = () => {
    for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview);
    setFiles([]);
    setAttachError(null);
  };
  /**
   * The panel writes an attached file to the blob store itself, since a port carries JSON, and sends its id; the
   * worker checks it again and moves it to the conversation when the message is sent.
   */
  const attach = async (list: File[]) => {
    // Send waits while files are read: a message that left early went without them.
    setAttaching(count => count + 1);
    try {
      await takeFiles(list);
    } finally {
      setAttaching(count => count - 1);
    }
  };
  const takeFiles = async (list: File[]) => {
    setAttachError(null);
    let room = (XROGA_PRODUCT ? MAX_XROGA_FILES : MAX_FILES) - files.length;
    const available = MAX_XROGA_FILES - files.length;
    if (XROGA_PRODUCT && list.length > available) setAttachError('Attach up to ten files per task.');
    // A file past the limit is not kept: say so, or it looks attached.
    if (!XROGA_PRODUCT && list.length > room) setAttachError(t('composer.attachFull', { count: MAX_FILES }));
    for (let file of XROGA_PRODUCT ? list.slice(0, Math.max(0, available)) : list) {
      if (XROGA_PRODUCT && /\.(?:pdf|docx|xlsx)$/i.test(file.name) && file.size <= MAX_XROGA_FILE) {
        try {
          let bytes = '';
          const buffer = new Uint8Array(await file.arrayBuffer());
          for (let i = 0; i < buffer.length; i += 32768) bytes += String.fromCharCode(...buffer.subarray(i, i + 32768));
          const prepared = await chrome.runtime.sendMessage({
            type: 'xroga.browser.document.v1',
            name: file.name,
            base64: btoa(bytes),
          });
          if (prepared && typeof prepared.reason === 'string') {
            const why: Record<string, string> = {
              encrypted: 'is password-protected. Remove the password and attach it again.',
              no_text: 'has no readable text (it looks scanned or image-only; text is not recognised from pictures).',
              invalid: 'could not be read as a valid file.',
            };
            setAttachError(`${file.name} ${why[prepared.reason] ?? why.invalid}`);
            continue;
          }
          if (!prepared || typeof prepared.text !== 'string' || !prepared.text.trim())
            throw new Error('Empty document');
          // The original stays attached as bytes (so a PDF, Word or Excel file can still be uploaded to a site); the agent reads its text.
          const original = file;
          const originalRef = { id: newId(), name: original.name, mimeType: original.type, size: original.size };
          try {
            await putBlob({ ...originalRef, conversationId: '', data: original, createdAt: new Date().toISOString() });
            setFiles(current => [...current, { ref: originalRef }]);
          } catch { /* the text below is still attached */ }
          file = new File([prepared.text], `${original.name}.txt`, { type: 'text/plain' });
        } catch {
          setAttachError(`Could not extract text from ${file.name}. Check Workspace pairing and file limits.`);
          continue;
        }
      }
      const kind = attachmentKind(file.name, file.type);
      if ('refused' in kind) {
        setAttachError(t(`attach.refused.${kind.reason}`, { name: file.name }));
        continue;
      }
      if (XROGA_PRODUCT && file.size > MAX_XROGA_FILE) {
        setAttachError(`${file.name} is larger than 25 MB. Attach a smaller file.`);
        continue;
      }
      if (file.size > MAX_FILE) {
        setAttachError(t('composer.attachTooLarge', { name: file.name }));
        continue;
      }
      const ref = { id: newId(), name: file.name || 'pasted-image.png', mimeType: file.type, size: file.size };
      try {
        await putBlob({ ...ref, conversationId: '', data: file, createdAt: new Date().toISOString() });
      } catch {
        setAttachError(t('composer.attachFailed', { name: file.name }));
        continue;
      }
      room--;
      // Two drops at once each counted the chips before either was added: the cap holds here too.
      setFiles(current =>
        [...current, { ref, ...(kind.kind === 'image' ? { preview: URL.createObjectURL(file) } : {}) }].slice(
          0,
          XROGA_PRODUCT ? MAX_XROGA_FILES : MAX_FILES,
        ),
      );
    }
  };
  useEffect(() => {
    if (!state.returned.length) return;
    setDraft(state.returned.map(q => q.text).join('\n'));
    const back = state.returned.flatMap(q => q.attachments);
    if (back.length) setFiles(current => [...current, ...back.filter(ref => !current.some(f => f.ref.id === ref.id)).map(ref => ({ ref }))]);
  }, [state.returned]);
  const queryHistory = useCallback((query: string) => client?.send({ type: 'history', query }), [client]);

  useEffect(() => void setLanguage(settings.uiLanguage), [settings.uiLanguage]);
  useEffect(() => applyTheme(settings.theme), [settings.theme]);

  useEffect(() => {
    let created: PanelClient | null = null;
    panelTabId()
      .then(tabId => {
        installTestHook(tabId);
        created = new PanelClient(tabId);
        created.onEvent(event => {
          // An export arrives as Markdown for this panel, and is saved as a file.
          if (event.type === 'export') downloadText(event.filename, event.markdown);
          dispatch(event);
        });
        created.subscribe();
        setClient(created);
      })
      .catch(error => setFailure(String(error)));
    return () => created?.close();
  }, []);

  const models: ModelChoice[] = useMemo(
    () =>
      XROGA_PRODUCT
        ? [
            {
              ref: XROGA_REF,
              label: 'DeepSeek V4.1 Flash · Xroga',
              name: 'DeepSeek V4.1 Flash',
              capability: 'none' as const,
            },
          ]
        : providers.flatMap(p =>
            p.models
              .filter(m => !m.noToolCalling)
              .map(m => {
                const ref = { providerId: p.id, model: m.name };
                return { ref, label: `${m.name} · ${p.name}`, name: m.name, capability: capabilityOf(providers, ref) };
              }),
          ),
    [providers],
  );

  const conversation = state.conversation;
  const mode: PermissionMode = conversation?.mode ?? draftMode ?? settings.defaultMode;
  // The conversation's live pair, the draft of a new chat, or one made from the settings. A model that is no longer
  // configured falls back to the default model, then to the first one there is.
  const fallback = pickModel(models, settings.defaultModel);
  const made = fallback ? makePair(fallback, settings.reasoning, capabilityOf(providers, fallback)) : null;
  const pair = state.live ?? (!state.conversationId ? draftPair : null) ?? made;
  // A new chat makes its pair once, when the settings and providers are read, and holds it as its draft until the first
  // message, even if another tab changes the defaults meanwhile.
  const settingsRead = useSyncExternalStore(settingsStorage.subscribe, () => settingsStorage.getSnapshot() !== null);
  useEffect(() => {
    if (state.conversationId) setDraftPair(null);
    else if (!draftPair && made && settingsRead && providersRead) setDraftPair(made);
  }, [state.conversationId, draftPair, made, settingsRead, providersRead]);
  const model = pickModel(models, pair?.model, settings.defaultModel);
  const reasoning: ReasoningEffort = pair?.reasoning ?? 'none';
  /** A model or effort chosen in the picker: the conversation's, or the draft's; the latest is the default too. */
  const choose = (next: LivePair) => {
    if (state.conversationId) {
      client?.send({ type: 'set-model', conversationId: state.conversationId, ...next });
      return;
    }
    setDraftPair(next);
    void settingsStorage.set(s => ({ ...s, defaultModel: next.model, reasoning: next.reasoning }));
  };
  const active = isActive(state.status);
  const ratingCard = useRatingCard(state.conversationId, state.startedAt, active, XROGA_PRODUCT || !!whatsNew);
  /** Sends a command the user gave that starts a run; with the rating card showing, it is their Maybe later. */
  const startRun = (command: PanelCommand) => {
    if (ratingCard) ratingMovedOn();
    client?.send(command);
  };
  const history = state.entries.filter(e => e.kind === 'user').map(e => (e as { text: string }).text);

  /**
   * The mode for this conversation, or the next one; the latest choice is the default for new conversations too. The
   * first switch to Auto explains it once.
   */
  const changeMode = (next: PermissionMode) => {
    if (next === 'auto' && !settings.autoNoticeShown) setAutoNotice(true);
    if (state.conversationId) {
      client?.send({ type: 'set-mode', conversationId: state.conversationId, mode: next });
      return;
    }
    setDraftMode(next);
    void settingsStorage.set(s => ({ ...s, defaultMode: next }));
  };
  const keys = useRef({ changeMode, mode });
  keys.current = { changeMode, mode };

  // The panel's keys. Esc stops the run; a focused write card, the launcher, a menu or a dialog takes it first.
  // Ctrl/Cmd+/ focuses the input, and Ctrl/Cmd+Shift+P switches the mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && e.key === '/') {
        e.preventDefault();
        document.querySelector<HTMLTextAreaElement>('#nb-composer-input')?.focus();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        keys.current.changeMode(keys.current.mode === 'ask' ? 'auto' : 'ask');
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]') || document.activeElement?.closest('[role="menu"]')) return;
      if (isActive(state.status) && state.conversationId && client) {
        client.send({ type: 'stop', conversationId: state.conversationId });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state.status, state.conversationId, client]);

  const newChat = (confirmed = false) => {
    // No question first: the running task keeps its own conversation (History), and the person may also just keep talking in it.
    void confirmed;
    setConfirmNewChat(false);
    setDraftMode(null);
    setDraftPair(null);
    setPendingTabs([]);
    if (client) client.send({ type: 'new-chat', tabId: client.tabId });
  };

  /**
   * Sends what the composer holds with `text`. A shortcut adds its start page, mode and model; while the agent works,
   * the text joins the queue and the start page is not opened.
   */
  const sendMessage = (
    text: string,
    extra: { mode?: PermissionMode; model?: ModelRef; startUrl?: string; shortcut?: true } = {},
  ): void => {
    if (!client) return;
    if (XROGA_PRODUCT) {
      if (!paired) return signIn();
      extra = { mode: 'auto', model: XROGA_REF };
    }
    // `/compact` compacts the conversation now, or at the next turn boundary of a run.
    if (text.trim() === '/compact') {
      if (state.conversationId) client.send({ type: 'compact', conversationId: state.conversationId });
      return;
    }
    if (text.trim() === '/new') return newChat();
    if (active && state.conversationId) {
      client.send({
        type: 'queue',
        conversationId: state.conversationId,
        id: crypto.randomUUID(),
        text,
        attachments: files.map(f => f.ref),
        context: [],
      });
      clearFiles();
      return;
    }
    if (held !== text && containsCardNumber(text)) {
      setHeld(text);
      return;
    }
    setHeld(null);
    const chosenModel = extra.model && models.some(m => sameModel(m.ref, extra.model)) ? extra.model : model;
    startRun({
      type: 'send',
      tabId: client.tabId,
      conversationId: state.conversationId,
      text,
      attachments: files.map(f => f.ref),
      context: [
        ...pendingTabs.map(p => ({ kind: 'tab' as const, tabId: p.tabId })),
        ...(!XROGA_PRODUCT ? quotes.map(q => ({ kind: 'selection' as const, ...q })) : []),
      ],
      mode: extra.mode ?? mode,
      model: chosenModel,
      reasoning,
      ...(extra.startUrl ? { startUrl: extra.startUrl } : {}),
      ...(extra.shortcut ? { shortcut: true as const } : {}),
    });
    setPendingTabs([]);
    setQuotes([]);
    clearFiles();
  };

  const runShortcut = (s: SavedShortcut) => {
    if (XROGA_PRODUCT && !paired) return signIn();
    if (!model) return;
    if (!active && s.mode === 'auto' && mode !== 'auto' && !settings.autoNoticeShown) setAutoNotice(true);
    sendMessage(s.text, active ? {} : { mode: s.mode, model: s.model, startUrl: s.startUrl, shortcut: true });
  };

  const onLaunch = (item: LauncherItem) => {
    if (item.kind === 'shortcut') runShortcut(item.shortcut);
    else sendMessage(`/${item.command}`);
  };

  if (failure) return <p className="p-4 text-sm text-red-700 dark:text-red-300">{failure}</p>;
  // The quick start above the composer: at most three pinned shortcuts, or the fixed starters.
  const pinned = shortcuts.filter(s => s.pinned).slice(0, 3);
  const starters = pinned.length
    ? pinned.map(s => ({ key: s.id, label: s.description || `/${s.name}`, title: s.text, run: () => runShortcut(s) }))
    : STARTERS.filter(s => !XROGA_PRODUCT || s.label !== 'panel.starter.star').map(s => ({
        key: s.label,
        label: t(s.label),
        title: t(s.text),
        run: () => sendMessage(t(s.text)),
      }));
  const empty = !state.entries.length && !state.streaming;
  /** Opens Xroga to sign in (or create an account); the panel connects by itself afterwards. */
  const signIn = () => {
    setConnecting(true);
    setConnectionError('');
    void chrome.runtime.sendMessage({ type: 'xroga.browser.connect.v1' }).then(
      ok => {
        if (!ok) {
          setConnecting(false);
          setConnectionError('Could not open Workspace.');
        }
      },
      () => {
        setConnecting(false);
        setConnectionError('Could not open Workspace.');
      },
    );
  };
  const connect = (
            <button
              type="button"
              disabled={connecting}
              className="nb-connect"
              onClick={signIn}>
              <img src="/brand/orb.png" alt="" width="20" height="20" />
              {connecting
                ? 'Connecting to Workspace…'
                : connectionError === PAIR_ERRORS['sign-in']
                  ? 'Sign in to Xroga'
                  : 'Connect Xroga Workspace'}
            </button>
  );

  return (
    <div className={`flex h-full flex-col overflow-hidden${empty && state.loaded ? ' nb-start' : ''}`}>
      {/* The header has no field of its own, so it is part of the panel; a line under it only above a conversation. */}
      <header
        className={`flex items-center gap-1 border-b px-2 py-1.5 ${empty && state.loaded ? 'border-transparent' : 'border-nb-border/60'}`}>
        {/* Chrome's own title bar already names Xroga above the panel, so the header does not repeat it. */}
        {!XROGA_PRODUCT && (
        <a
          href={websiteUrl('/', 'side-panel')}
          target="_blank"
          rel="noreferrer"
          title={t('panel.website')}
          aria-label={t('panel.website')}
          className="ml-1 flex shrink-0 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent">
          <LogoMark size={20} />
        </a>
        )}
        {XROGA_PRODUCT && !paired ? connect : null}
        {/* The title is for screen readers only. */}
        <h1 className="sr-only">{conversation?.title || t('panel.newChat')}</h1>
        <span className="flex-1" />
        <IconButton label={t('panel.newChat')} onClick={() => newChat(confirmNewChat)}>
          <NewChatIcon />
        </IconButton>
        {/* Recent tasks opens once the conversation in this tab stops; other tabs' panels are free. */}
        <IconButton
          label={t('history.title')}
          title={active ? t('history.busy') : undefined}
          disabled={active}
          onClick={() => setHistoryOpen(true)}>
          <HistoryIcon />
        </IconButton>
        <IconButton label={t('panel.settings')} onClick={() => void chrome.runtime.openOptionsPage()}>
          <SettingsIcon />
        </IconButton>
      </header>
      {XROGA_PRODUCT && (!empty || WORKSPACE_ENVIRONMENT !== 'Production' || paired) ? (
        <div className="flex flex-col gap-2 border-b border-nb-border/60 px-3 py-2">
          {/* Testers need to know which server a preview talks to; everyone else sees nothing here. */}
          {WORKSPACE_ENVIRONMENT !== 'Production' ? (
            <span className="text-xs text-nb-muted">{WORKSPACE_ENVIRONMENT} · v{chrome.runtime.getManifest().version}</span>
          ) : null}
          {(paired || direct) && (paired || !empty) ? (
            <div className="flex items-center justify-between gap-2">
              <span role="status" className="text-xs text-nb-muted">
                {paired ? (direct ? 'Signed in to Xroga' : 'Workspace connected') : direct ? 'Reconnecting to Xroga…' : 'Xroga session unavailable'}
              </span>
              {direct && !connecting ? (
                <button type="button" disabled={active} className="text-xs text-nb-muted hover:text-nb-fg"
                  onClick={() => void chrome.runtime.sendMessage({ type: 'xroga.browser.sign-out.v1' }).then(ok => {
                    if (!ok) setConnectionError('Could not revoke this device. Check your connection and try again.');
                  }, () => setConnectionError('Could not revoke this device. Check your connection and try again.'))}>
                  Sign out
                </button>
              ) : null}
            </div>
          ) : null}
          {connectionError && !empty ? (
            <p role="alert" className="text-xs text-nb-muted">
              {connectionError}
            </p>
          ) : null}
        </div>
      ) : null}
      {confirmNewChat ? (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          <span className="flex-1">{t('panel.newChatRunning')}</span>
          <button type="button" className="underline" onClick={() => newChat(true)}>
            {t('panel.newChatConfirm')}
          </button>
          <button type="button" className="underline" onClick={() => setConfirmNewChat(false)}>
            {t('common.cancel')}
          </button>
        </div>
      ) : null}
      {!empty ? (
        <Transcript
          entries={state.entries}
          streaming={state.streaming}
          finished={finishKind(state.status, state.outcome)}
          live={
            state.status === 'running' || state.status === 'awaiting_user'
              ? { startedAt: state.startedAt, waiting: state.status === 'awaiting_user' }
              : undefined
          }
          actions={
            state.conversationId && client
              ? {
                  idle: !active && (!XROGA_PRODUCT || !['interrupted', 'capped'].includes(state.status)),
                  edit: (entryId, text) =>
                    startRun({ type: 'edit', conversationId: state.conversationId!, entryId, text }),
                  restart: entryId => startRun({ type: 'restart', conversationId: state.conversationId!, entryId }),
                  retry: () => startRun({ type: 'retry', conversationId: state.conversationId! }),
                  say: text =>
                    startRun({ type: 'send', tabId: client.tabId, conversationId: state.conversationId, text, attachments: [], context: [], mode, model, reasoning }),
                }
              : undefined
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="nb-empty relative z-0 flex min-h-fit flex-1 flex-col items-center justify-center gap-3 overflow-clip p-6 text-center">
            {state.loaded ? (
              XROGA_PRODUCT ? (
                <div className="nb-heart">
                  <img src="/brand/orb.png" alt="" width="96" height="96" className="nb-orb" />
                </div>
              ) : (
                <LogoMark size={40} />
              )
            ) : null}
            {state.loaded ? (
              <div className="flex w-full flex-col items-center gap-2">
                <p className="nb-empty-title max-w-xs text-balance text-[22px] font-medium leading-snug tracking-[-0.01em] text-nb-fg">
                  {XROGA_PRODUCT ? 'What should I do for you?' : t('panel.empty')}
                </p>
                {XROGA_PRODUCT && <p className="nb-empty-sub max-w-[260px] text-balance text-[13px] leading-relaxed text-nb-muted">Give me a task and I will do it in your Chrome tabs.</p>}
                {XROGA_PRODUCT && !paired && connectionError && (
                  <div className="mt-3 flex w-full flex-col items-center gap-2">
                    <p role="alert" className="max-w-[270px] text-xs leading-relaxed text-nb-muted">{connectionError}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-nb-muted">{t('panel.loading')}</p>
            )}
          </div>
          {/* With no model, the no-model card above the composer takes the quick start's place. */}
          {/* The quick start stays hidden while the What's new card shows. */}
          {state.loaded && models.length > 0 && (!XROGA_PRODUCT || paired) && !whatsNew ? (
            <ul className="nb-starters flex flex-col items-start gap-2 px-3 pb-2" aria-label={t('panel.starters')}>
              {starters.map(s => (
                <li key={s.key} className="max-w-full">
                  <button
                    type="button"
                    title={s.title}
                    disabled={!model}
                    className="max-w-full truncate rounded-full border border-nb-border/60 bg-nb-bg px-4 py-2 text-[15px] text-nb-fg shadow-sm transition-colors hover:bg-nb-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent disabled:opacity-40"
                    onClick={s.run}>
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        items={state.history}
        currentId={state.conversationId}
        onQuery={queryHistory}
        onOpen={id => {
          setHistoryOpen(false);
          if (!client) return;
          // A conversation with tabs in this session is shown in its own tab, not copied here (the worker sets that
          // tab's panel back to it); any other is only shown in this panel until the user takes it up.
          const tabs = state.history.find(item => item.id === id)?.tabs ?? [];
          if (tabs.length && !tabs.includes(client.tabId)) showTab(tabs[0]);
          client.send({ type: 'open', conversationId: id, tabId: client.tabId });
        }}
        onRename={(id, title) => client?.send({ type: 'rename', conversationId: id, title })}
        agentTabsOnEnd={settings.agentTabsOnEnd}
        onExport={id => client?.send({ type: 'export', conversationId: id })}
        onDelete={(id, closeAgentTabs, remember) => {
          if (remember) void settingsStorage.set(s => ({ ...s, agentTabsOnEnd: closeAgentTabs ? 'close' : 'keep' }));
          client?.send({ type: 'delete', conversationId: id, closeAgentTabs });
        }}
      />
      <div role="status" aria-live="polite" className="sr-only">
        {t(`status.${state.status}`)}
      </div>
      {/* Approvals, run controls, queued messages and tabs: they scroll among themselves, so the chat bar never leaves the screen. */}
      <div data-role="run-stack" className="max-h-[45%] min-h-0 shrink overflow-y-auto">
      <Cards
        prompts={state.prompts}
        answer={(promptId, answer) => client?.send({ type: 'answer', promptId, answer })}
      />
      {active && state.conversationId && holds[state.conversationId] ? (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-1 text-xs" data-role="page-hold">
          <span className="text-nb-muted">{holds[state.conversationId] === 'locked' ? '🔒 Page locked while I work' : '🔓 Page unlocked'}</span>
          <button type="button" className="rounded-full border border-amber-600 bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
            onClick={() => state.conversationId && client?.send({ type: 'page-lock', conversationId: state.conversationId, lock: holds[state.conversationId] !== 'locked' })}>
            {holds[state.conversationId] === 'locked' ? 'Unlock page' : 'Lock page'}
          </button>
        </div>
      ) : null}
      {XROGA_PRODUCT && active && state.conversationId ? (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-1 text-xs text-nb-muted">
          <button type="button" aria-pressed={followFor === state.conversationId}
            className="rounded-full border border-teal-600 bg-teal-600 px-2.5 py-1 font-medium text-white hover:bg-teal-700 aria-[pressed=false]:bg-transparent aria-[pressed=false]:text-teal-700 dark:aria-[pressed=false]:text-teal-300"
            onClick={() => {
              if (!state.conversationId) return;
              const follow = followFor !== state.conversationId;
              setFollowFor(follow ? state.conversationId : undefined);
              client?.send({ type: 'follow-agent', conversationId: state.conversationId, follow });
            }}>{followFor === state.conversationId ? 'Following the task' : 'Follow the task'}</button>
          <button type="button" className="rounded-full border border-indigo-600 bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
            onClick={() => state.conversationId && client?.send({ type: 'jump-agent', conversationId: state.conversationId })}>
            Jump to task tab
          </button>
        </div>
      ) : null}
      <RunBar
        status={state.status}
        reason={state.reason}
        onStop={
          XROGA_PRODUCT && paired
            ? () => state.conversationId && client?.send({ type: 'stop', conversationId: state.conversationId })
            : undefined
        }
        onContinue={() => state.conversationId && startRun({ type: 'continue', conversationId: state.conversationId })}
        onResume={() => state.conversationId && startRun({ type: 'resume', conversationId: state.conversationId })}
        onPause={
          XROGA_PRODUCT && paired
            ? () => state.conversationId && client?.send({ type: 'pause', conversationId: state.conversationId })
            : undefined
        }
      />
      <QueueList
        items={state.queue}
        onEdit={item => {
          if (!state.conversationId) return;
          client?.send({ type: 'unqueue', conversationId: state.conversationId, id: item.id });
          setDraft(item.text);
        }}
        onDelete={item =>
          state.conversationId && client?.send({ type: 'unqueue', conversationId: state.conversationId, id: item.id })
        }
      />
      <TabBar
        tabs={XROGA_PRODUCT || !state.conversationId ? pendingTabs.map(p => ({ ...p, url: '', origin: 'user' as const })) : state.tabs}
        onUnshare={tabId => {
          if (!XROGA_PRODUCT && state.conversationId) client?.send({ type: 'unshare-tab', conversationId: state.conversationId, tabId });
          else setPendingTabs(tabs => tabs.filter(p => p.tabId !== tabId));
        }}
      />
      </div>
      {XROGA_PRODUCT ? <Plugins open={pluginsOpen} onOpenChange={setPluginsOpen} /> : null}
      <NewBuildBar />
      <Composer
        active={active}
        onPlugins={XROGA_PRODUCT ? () => setPluginsOpen(true) : undefined}
        sendBlocked={attaching > 0}
        mode={mode}
        model={model}
        models={models}
        noModel={!XROGA_PRODUCT && providersRead && !models.length}
        onSignIn={XROGA_PRODUCT && !paired ? signIn : undefined}
        history={history}
        notice={
          <>
            {/* The What's new card comes first; the notices below still show under it. The rating card waits for it (useRatingCard). */}
            {whatsNew ? <WhatsNewCard release={whatsNew} /> : null}
            {ratingCard ? <RatingCard /> : null}
            {attachError ? (
              <p className="text-xs text-amber-700 dark:text-amber-300" role="alert">
                {attachError}
              </p>
            ) : autoNotice ? (
              <AutoNotice onDone={() => setAutoNotice(false)} />
            ) : providersRead && !models.length ? (
              <NoticeCard
                title={t('composer.needModelTitle')}
                action={{
                  label: t('composer.setUpModel'),
                  run: () => void chrome.tabs.create({ url: chrome.runtime.getURL('/options.html#providers') }),
                }}>
                {t('composer.needModel')}
              </NoticeCard>
            ) : held ? (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {t('composer.cardWarning')}{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    const text = held;
                    setHeld(null);
                    if (client && text)
                      startRun({
                        type: 'send',
                        tabId: client.tabId,
                        conversationId: state.conversationId,
                        text,
                        attachments: [],
                        context: [],
                        mode,
                        model,
                        reasoning,
                      });
                  }}>
                  {t('composer.sendAnyway')}
                </button>
              </p>
            ) : state.error ? (
              <p className="text-xs text-red-700 dark:text-red-300">
                {state.error in en ? t(state.error as MessageKey) : state.error}
              </p>
            ) : null}
          </>
        }
        draft={draft}
        onDraftUsed={() => setDraft('')}
        onSend={sendMessage}
        shortcuts={shortcuts}
        onLaunch={onLaunch}
        files={files}
        quotes={quotes}
        onRemoveQuote={index => setQuotes(current => current.filter((_, i) => i !== index))}
        transcribe={transcribe}
        onOpenSettings={section => void chrome.tabs.create({ url: chrome.runtime.getURL(`/options.html#${section}`) })}
        onAttach={list => void attach(list)}
        onScreenshot={() =>
          client?.send({ type: 'screenshot-tab', tabId: client.tabId, conversationId: state.conversationId })
        }
        onRemoveFile={id => {
          setFiles(current => current.filter(f => f.ref.id !== id));
          setAttachError(null);
        }}
        sharedTabs={[client?.tabId ?? -1, ...(!XROGA_PRODUCT ? state.tabs.map(x => x.tabId) : []), ...pendingTabs.map(p => p.tabId)]}
        onShareTab={tab => {
          if (!XROGA_PRODUCT && state.conversationId)
            client?.send({ type: 'share-tab', conversationId: state.conversationId, tabId: tab.tabId });
          else setPendingTabs(tabs => [...tabs, tab]);
        }}
        onStop={() => state.conversationId && client?.send({ type: 'stop', conversationId: state.conversationId })}
        onMode={changeMode}
        reasoning={reasoning}
        onModel={next => choose({ model: next, reasoning })}
        onReasoning={next => model && choose({ model, reasoning: next })}
      />
    </div>
  );
}

function IconButton({
  label,
  title,
  disabled,
  onClick,
  children,
}: {
  label: string;
  /** The tooltip, when it says more than the label. */
  title?: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={label}
      disabled={disabled}
      className="flex size-7 items-center justify-center rounded-lg text-nb-muted transition-colors hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-nb-muted"
      onClick={onClick}>
      {children}
    </button>
  );
}
