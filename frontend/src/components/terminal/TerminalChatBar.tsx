'use client';

import { useRouter } from 'next/navigation';
import { buildIdsIn, builds } from '@/lib/browserBuilder/runner';
import { isAudioFile, isChatAttachment, isVideoFile, MAX_CHAT_ATTACHMENTS, readyToSend } from '@/lib/chatUploads';
import { pastedTextFile } from '@/lib/pastedText';
import { showSentPreviews } from '@/lib/sentPreviews';
import { canRecordMeeting, canRecordScreen, recordMeeting, recordScreen, type MeetingRecording, type Recording } from '@/lib/video/recordScreen';
import { isPhoto, keepCollection } from '@/lib/video/collections';
import { reservePicture } from '@/lib/video/pictures';
import { codeAttachments, followUpVideoAttachments, pictureAttachments, videoAttachments, videoSession } from '@/lib/video/workspace';
import ComputerCard from './ComputerCard';
import ModeMenu, { ComputerButton } from './ModeMenu';
import { computer } from '@/lib/computer/store';
import { VideoShelf } from './VideoShelf';
import { paperAttachments } from '@/lib/papers/chat';
import { ModelDownloadDialog } from './ModelDownloadDialog';
import { OwnVoiceDialog } from './OwnVoiceDialog';
import { isLocalChromeRequest, useWorkspaceBrowserOperator, WorkspaceBrowserProgress } from '@/components/browser/WorkspaceBrowserOperator';

import { useSyncExternalStore, useEffect, useRef, useState, useCallback } from 'react';
import { useTerminalChat } from '@/context/TerminalChatContext';
import { ChatBarActionsMenu } from './ChatBarActionsMenu';
import { ProjectsQuickPopover } from './ProjectsQuickPopover';
import { ComposerToolChip } from './ComposerToolChip';
import type { ComposerInsertOptions } from './ChatBarActionsMenu';
import { buildComposerPreamble, COMPOSER_COMMANDS, COMPOSER_SKILLS, useComposerToolsStore } from '@/store/useComposerToolsStore';
import { usePrivacyStore } from '@/store/usePrivacyStore';
import { useHydrated } from '@/hooks/useHydrated';
import { uploadChatImage, type ChatAttachment } from '@/lib/api';
import { IntegrationsModal } from './IntegrationsModal';
import { GithubRepoModal } from './GithubRepoModal';
import { ChatbarShell } from '@/components/ui/Uiverse';
import {
  ChatBarDragOverlay,
  ChatBarInputRow,
  } from './ChatBarParts';
import { ChatBarFileGrid } from './ChatBarFileGrid';
import type { SendButtonState } from './ChatBarButtons';
import { autocorrectText } from '@/lib/chatSuggestions';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { dispatchCompanionEvent } from '@/lib/companion';
import { UsageMeter, USAGE_CHANGED } from './UsageMeter';
import { useTypingPlaceholder } from './useTypingPlaceholder';
import { useButtonHints } from './useButtonHints';
import { nextStepOf } from '@/lib/terminal/nextStep';
import toast from 'react-hot-toast';
import { ensureSelectedRepoFolder } from '@/lib/repoSessionsIndex';
import { composerMaxHeightForViewport } from '@/lib/chatComposerSizing';
import { useWorkspaceIdentity } from '@/components/layout/WorkspaceIdentityContext';
import { useWorkspaceAuthGate } from '@/components/workspace/WorkspaceAuthGate';
import { X, Folder, Puzzle } from 'lucide-react';
import startStyles from '@/components/dashboard/WorkspaceNewTerminal.module.css';
import { buildArtifactContextPreamble, useXrogaArtifactContext } from '@/lib/xrogaArtifactContext';
import { appendVoiceTranscript } from '@/lib/terminal/voiceRecording';
import { XrogaVoiceControl } from './XrogaVoiceControl';
import { WorkingElsewhere } from './WorkingElsewhere';
import { getSelectedRepoContext } from '@/lib/repoContext';
import { nativeWorkSkillById, buildNativeWorkSkillPrompt } from '@/lib/nativeWorkSkills';
import { PREVIEW_URL } from '@/components/workforce/api';
import { sendMention } from '@/components/workforce/send';
import { useMentionables } from '@/components/workforce/mentionables';

const MIN_INPUT_H = 32;
const COMPOSER_PLACEHOLDERS = [
  'Ask Xroga anything…',
  'Want to build something? Build it…',
  'Have a question? Just ask…',
  'Build a website or an app…',
] as const;
const SLASH_ACTIONS = [
  { key: 'research', label: 'Research the web', text: 'Research this topic using current sources and cite the evidence: ' },
  { key: 'build', label: 'Build an app', text: 'Build a working app for this outcome, then test it: ' },
  { key: 'workflow', label: 'Plan a workflow', text: 'Plan a workflow with steps, permissions, approvals, and verified outputs for: ' },
  { key: 'browser', label: 'Browser automation', text: 'Use the browser to test these interactions and report evidence: ' },
  { key: 'employee', label: 'AI employee', text: 'Plan an AI employee for this outcome, showing permissions and approval steps: ' },
  { key: 'work-pack', label: 'Work pack', text: 'Plan a work pack with the required employees, tools, approvals, and outputs for: ' },
] as const;

function composerMaxHeight() {
  if (typeof window === 'undefined') return 320;
  // A long build brief should be comfortably editable on desktop while leaving
  // enough of the terminal visible to preserve context. Phones use the visual
  // viewport so the composer also contracts when the software keyboard opens.
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  return composerMaxHeightForViewport(window.innerWidth, viewportHeight);
}

function renameFile(file: File, newName: string) {
  return new File([file], newName, { type: file.type, lastModified: file.lastModified });
}

export function TerminalChatBar({ starter = false }: { starter?: boolean }) {
  const router = useRouter();
  const browserOperator = useWorkspaceBrowserOperator();
  const [browserPrompted, setBrowserPrompted] = useState(false);
  const workspaceIdentity = useWorkspaceIdentity();
  const isGuest = workspaceIdentity.status === 'guest';
  const { requestAuthGate } = useWorkspaceAuthGate();
  const {
    prompt,
    setPrompt,
    sessionId,
    projectId,
    sessionRestoring,
    loading,
    submit,
    stop,
    startNewChat,
    messages,
  } = useTerminalChat();
  const hydrated = useHydrated();
  const activeArtifactId = useXrogaArtifactContext((state) => state.activeArtifactId);
  const activeArtifactTitle = useXrogaArtifactContext((state) => state.activeArtifactTitle);
  const artifactSelections = useXrogaArtifactContext((state) => state.selections);
  const removeArtifactSelection = useXrogaArtifactContext((state) => state.removeSelection);
  const clearArtifactContext = useXrogaArtifactContext((state) => state.clear);
  const incognitoRaw = usePrivacyStore((s) => s.incognito);
  const incognito = hydrated && incognitoRaw;
  const fileRef = useRef<HTMLInputElement>(null);
  // Only this chat's builds: the button must not keep turning for work that is somewhere else or over.
  const buildsHere = useSyncExternalStore(builds.subscribe, () => buildIdsIn(messages).filter(builds.busy).join(' '), () => '');
  const building = Boolean(buildsHere);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  /**
   * Cursor-style typing: local draft owns keystrokes so the swarm tree does not
   * re-render on every letter (that caused double characters / rewritten input).
   */
  const [draft, setDraft] = useState(prompt);
  const [voiceEpoch, setVoiceEpoch] = useState(0);
  const [shortcutIndex, setShortcutIndex] = useState(0);
  // After a reload, new files do not take the ids this conversation already uses for earlier ones.
  useEffect(() => {
    for (const message of messages) for (const file of [...(message.attachedFiles ?? []), ...(message.madeFiles ?? [])]) {
      if (file.videoId) videoSession.reserve(file.videoId);
      if (file.pictureId) reservePicture(file.pictureId);
    }
  }, [messages]);
  const [selectedTool, setSelectedTool] = useState<({ scaffold: string } & ComposerInsertOptions) | null>(null);
  const enabledSkills = useComposerToolsStore((state) => state.enabledSkills);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useTypingPlaceholder(textareaRef, COMPOSER_PLACEHOLDERS, !incognito && !draft);
  const hints = useButtonHints();
  // Offered under the finished answer: Tab puts it in the box, Enter sends it. Nothing is sent by itself.
  const nextStep = loading || incognito || draft ? '' : nextStepOf(messages);
  const takeNextStep = () => { setDraft(nextStep); draftRef.current = nextStep; textareaRef.current?.focus(); };
  useEffect(() => { if (!loading) window.dispatchEvent(new Event(USAGE_CHANGED)); }, [loading]);
  const composingRef = useRef(false);
  const lastExternalPrompt = useRef(prompt);

  // Sync only when parent injects a new prompt (prefill / clear) — never while typing
  useEffect(() => {
    if (prompt === lastExternalPrompt.current) return;
    lastExternalPrompt.current = prompt;
    if (prompt !== draftRef.current) {
      setDraft(prompt);
      draftRef.current = prompt;
    }
  }, [prompt]);

  // Keep the provider's durable draft current without making the entire terminal
  // tree render on every keystroke. The provider persists this value after a short
  // debounce, so route navigation and hard refresh both restore unsent work.
  useEffect(() => {
    if (draft === prompt) return;
    const timer = window.setTimeout(() => {
      lastExternalPrompt.current = draft;
      setPrompt(draft);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, prompt, setPrompt]);
  // Library → Workspace: the selected native Skill is placed in the existing
  // composer, never auto-sent and never opened in a second chat/mode.
  useEffect(() => {
    if (typeof window === 'undefined' || sessionRestoring) return;
    const url = new URL(window.location.href);
    const skill = nativeWorkSkillById(url.searchParams.get('nativeSkill'));
    if (!skill || url.pathname !== '/workspace') return;
    // Library starts a fresh, unassigned conversation in Recents; the plus-menu
    // picker intentionally keeps its existing conversation instead.
    startNewChat();
    const scaffold = buildNativeWorkSkillPrompt(skill);
    const next = scaffold;
    setSelectedTool({label:skill.title,category:'Native Skill',description:skill.description,tone:'purple',scaffold});
    setDraft(next);
    draftRef.current = next;
    lastExternalPrompt.current = next;
    setPrompt(next);
    url.searchParams.delete('nativeSkill');
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    window.setTimeout(()=>textareaRef.current?.focus(),80);
  },[setPrompt,sessionRestoring,startNewChat]);


  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [projectsQuickOpen, setProjectsQuickOpen] = useState(false);
  const projectsButtonRef = useRef<HTMLButtonElement>(null);
  const pluginsButtonRef = useRef<HTMLButtonElement>(null);
  const [githubOpen, setGithubOpen] = useState(false);
  const [githubConnected, setGithubConnected] = useState(false);
  const [vercelConnected, setVercelConnected] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const filesRef = useRef(files);
  filesRef.current = files;
  const [videoIds, setVideoIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [sendState, setSendState] = useState<SendButtonState>('idle');
  const nextWritten = (loading || building) && sendState !== 'sending' && Boolean(draft.trim());
  const [composerSignal, setComposerSignal] = useState(true);
  const composerSignalTimer = useRef<number | null>(null);
  const triggerComposerSignal = useCallback((duration = 1200) => {
    setComposerSignal(true);
    if (composerSignalTimer.current !== null) window.clearTimeout(composerSignalTimer.current);
    composerSignalTimer.current = window.setTimeout(() => {
      setComposerSignal(false);
      composerSignalTimer.current = null;
    }, duration);
  }, []);

  // A short inner sweep introduces the composer, then yields to its steady border.
  // It is deliberately transient: the input should not glow forever while idle.
  useEffect(() => {
    triggerComposerSignal(2400);
    return () => {
      if (composerSignalTimer.current !== null) window.clearTimeout(composerSignalTimer.current);
    };
  }, [isGuest, requestAuthGate, triggerComposerSignal]);

  useEffect(() => {
    if (uploading) triggerComposerSignal(1800);
  }, [triggerComposerSignal, uploading]);

  useEffect(() => {
    if (loading) setSendState('thinking');
    else if (sendState === 'thinking') setSendState('launched');
  }, [loading, sendState]);

  useEffect(() => {
    if (sendState !== 'launched') return;
    const t = setTimeout(() => setSendState('idle'), 1400);
    return () => clearTimeout(t);
  }, [sendState]);

  useEffect(() => {
    if (isGuest) {
      setGithubConnected(false);
      setVercelConnected(false);
      return;
    }
    void api.github
      .status()
      .then((s) => setGithubConnected(s.connected))
      .catch(() => setGithubConnected(false));
    void api.vercel
      .status()
      .then((s) => setVercelConnected(s.connected))
      .catch(() => setVercelConnected(false));
  }, [isGuest]);

  // Sidebar "New Terminal" creates a clean task inside the active project. Project
  // selection is canonical workspace state and must survive task creation; only the
  // explicit "New product" action is allowed to clear it.
  useEffect(() => {
    const onNewTerminal = () => {
      if (incognito) return;
      triggerComposerSignal(2400);
      window.setTimeout(() => textareaRef.current?.focus(), 100);
    };
    window.addEventListener('xroga-request-new-terminal', onNewTerminal);
    return () => window.removeEventListener('xroga-request-new-terminal', onNewTerminal);
  }, [incognito, triggerComposerSignal]);

  const askRef = useRef(submit);
  askRef.current = submit;
  useEffect(() => {
    const onCompanionAsk = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; send?: boolean }>).detail;
      const text = detail?.text?.trim() ?? '';
      // A button inside an answer, pressed by the reader, asks its question at once.
      if (text && detail?.send && !incognito) { void askRef.current(text, false, false); return; }
      if (text) {
        setDraft(text);
        draftRef.current = text;
        setPrompt(text);
        lastExternalPrompt.current = text;
      }
      window.setTimeout(() => textareaRef.current?.focus(), 80);
    };
    window.addEventListener('xroga:companion-ask', onCompanionAsk);
    return () => window.removeEventListener('xroga:companion-ask', onCompanionAsk);
  }, [incognito, setPrompt]);

  async function ensureRepoWorkspace(): Promise<boolean> {
    // GitHub is optional. For authorized repository operations, the individual
    // tool must still require a valid account, scoped repo and permissions.
    if (getSelectedRepoContext()?.repo) ensureSelectedRepoFolder();
    return true;
  }

  async function handleSubmit(e: React.FormEvent, interrupt = false) {
    e.preventDefault();
    if (composingRef.current) return;
    const raw = (textareaRef.current?.value ?? draft).trim();
    // With a computer connected a path or a command may be meant, so the words are left as typed.
    const text = computer.state().connected || computer.state().folder ? raw : autocorrectText(raw);
    if (!text && files.length === 0 && videoIds.length === 0) return;
    hints.dismiss('send');
    // "@team …" or "@<AI employee> …" gives the work to the AI workforce instead of the chat.
    if (!incognito && raw.startsWith('@') && (!isGuest || PREVIEW_URL) && files.length === 0 && videoIds.length === 0) {
      try {
        if (await sendMention(raw)) {
          setDraft('');
          draftRef.current = '';
          lastExternalPrompt.current = '';
          setPrompt('');
          return;
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Your AI team could not take this. Try again.');
        return;
      }
    }
    if (!incognito && !isGuest && isLocalChromeRequest(raw)) {
      setBrowserPrompted(true);
      const goal = raw.replace(/^\s*\/chrome\s*/i, '').trim();
      if (goal && await browserOperator?.start(goal, files)) {
        setDraft('');
        draftRef.current = '';
        lastExternalPrompt.current = '';
        setPrompt('');
        setFiles([]);
        setSelectedTool(null);
      }
      return;
    }
    setVoiceEpoch(value => value + 1);
    setDraft(text);
    draftRef.current = text;
    setPrompt(text);
    lastExternalPrompt.current = text;

    if (!(await ensureRepoWorkspace())) {
      setSendState('idle');
      return;
    }

    dispatchCompanionEvent({ type: 'prompt_submitted', message: 'Xroga accepted your prompt and is preparing the real execution route.', source: 'runtime' });

    if (loading && !interrupt) {
      await submit(text, false, false);
      return;
    }

    if (loading && interrupt) {
      setSendState('sending');
      await submit(text, false, true);
      if (!loading) setSendState('launched');
      return;
    }

    setSendState('sending');

    let attachments: ChatAttachment[] | undefined;
    const uploadable = files.filter(isChatAttachment);
    // Videos added now, or the earlier videos this follow-up is about.
    const earlierFiles = messages.flatMap(message => [...(message.attachedFiles ?? []), ...(message.madeFiles ?? [])]);
    const earlierVideos = [...new Set(earlierFiles.flatMap(file => file.videoId ? [file.videoId] : []))];
    const earlierPictures = [...new Set(earlierFiles.flatMap(file => file.pictureId ? [file.pictureId] : []))];
    const earlierPapers = [...new Set(earlierFiles.flatMap(file => file.paperId ? [file.paperId] : []))];
    const newVideos = videoIds.flatMap(id => videoSession.find(id) ?? []);
    if (uploadable.length > 0 || newVideos.length > 0 || earlierVideos.length > 0 || earlierPapers.length > 0) {
      setUploading(true);
      try {
        const own = uploadable.length ? await readyToSend(uploadable, text) : [];
        const video = newVideos.length
          ? await videoAttachments(newVideos, own.length + (uploadable.some(file => file.type.startsWith('image/')) ? 1 : 0), text)
          : await followUpVideoAttachments(earlierVideos, text);
        const pictures = own.length >= MAX_CHAT_ATTACHMENTS ? [] : await pictureAttachments(uploadable, own, [], text, video.length > 0);
        // PDFs to work on: pictures beside them are pages, stamps and signatures, and not something to edit.
        const papers = await paperAttachments(uploadable, own, earlierPapers, earlierPictures, text);
        const codes = await codeAttachments(uploadable, text);
        const all = [...codes, ...video, ...papers, ...(papers.length ? [] : pictures), ...own].slice(0, MAX_CHAT_ATTACHMENTS);
        if (all.reduce((size, attachment) => size + attachment.url.length, 0) > 21_000_000) {
          throw new Error('These files are too large to send together. Send fewer or smaller files.');
        }
        attachments = all.length ? all : undefined;
        if (attachments) await showSentPreviews(attachments, files);
        setFiles([]);
        setVideoIds([]);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'These files could not be read. Try a smaller file.');
        setUploading(false);
        setSendState('idle');
        return;
      }
      setUploading(false);
    }

    const hasAttach = Boolean(attachments?.length);
    const promptText =
      text ||
      (hasAttach
        ? newVideos.length ? newVideos.every(entry => isAudioFile(entry.file)) ? 'Summarise what is said in the attached recording, with times.' : 'Study the attached video and describe what happens, with times.'
          : (await import('@/lib/parseImageContent')).defaultAttachmentPrompt('', uploadable)
        : undefined);

    setDraft('');
    setSelectedTool(null);
    draftRef.current = '';
    lastExternalPrompt.current = '';
    setPrompt('');
    // Rules and skill packs are prefixed here rather than stored server-side, because
    // there is no backend field for custom instructions — prefixing the prompt is the
    // only mechanism that genuinely reaches the model. The composer states that the
    // preamble is attached, so nothing is rewritten behind the user's back.
    const preamble = buildComposerPreamble(
      useComposerToolsStore.getState().rules,
      useComposerToolsStore.getState().enabledSkills,
      useComposerToolsStore.getState().preferences,
    );
    const artifactPreamble = incognito ? '' : buildArtifactContextPreamble(useXrogaArtifactContext.getState());
    await submit(
      promptText ? `${preamble}${artifactPreamble}${promptText}` : promptText,
      false,
      false,
      attachments,
    );
    if (!loading) setSendState('launched');
  }

  const handleVoiceDraft = useCallback(
    (spokenText: string) => {
      const text = appendVoiceTranscript(draftRef.current, spokenText);
      setDraft(text);
      draftRef.current = text;
      setPrompt(text);
      lastExternalPrompt.current = text;
      triggerComposerSignal(700);
    },
    [setPrompt, triggerComposerSignal],
  );

  async function applyStyleFromFile(file: File, stylePrompt: string) {
    if (!(await ensureRepoWorkspace())) return;
    setUploading(true);
    try {
      const url = await uploadChatImage(file);
      const text =
        stylePrompt.trim() ||
        'Transform this image with a modern cinematic look while keeping the same subject';
      setFiles([]);
      setPrompt('');
      await submit(text, false, false, [{ url, mimeType: file.type, name: file.name }]);
    } catch {
      toast.error('Could not upload image for style transfer');
    } finally {
      setUploading(false);
    }
  }

  /** Baseline prompt before the current mic session — speech replaces after baseline. */
  const addFiles = useCallback((list: FileList | readonly File[] | null) => {
    if (!list?.length) return;
    if (isGuest) {
      requestAuthGate('upload');
      return;
    }
    // More photos than one message holds become a collection, which is searched on this device.
    const photos = [...list].filter(isPhoto), many = photos.length > MAX_CHAT_ATTACHMENTS ? keepCollection(photos) : undefined;
    const incoming = [...(many ? [many.note] : []), ...Array.from(list).filter(file => isChatAttachment(file) && !(many && isPhoto(file)))];
    const videos = [...list].filter(file => isVideoFile(file) || isAudioFile(file));
    if (!incoming.length && !videos.length) {
      toast.error('Supported: images, videos, sound recordings, PDF, Word (DOCX), Excel (XLSX), PowerPoint (PPTX), CSV, JSON, text, source code and ZIP');
      return;
    }
    triggerComposerSignal(1800);
    if (incoming.length + filesRef.current.length > MAX_CHAT_ATTACHMENTS) toast.error(`Up to ${MAX_CHAT_ATTACHMENTS} files fit in one message, so ${incoming.length + filesRef.current.length - MAX_CHAT_ATTACHMENTS} were not added. Send them in the next message, or together as one ZIP.`);
    if (incoming.length) setFiles((prev) => [...prev, ...incoming].slice(0, MAX_CHAT_ATTACHMENTS));
    if (videos.length) {
      const free = MAX_CHAT_ATTACHMENTS - videoIds.length;
      if (videos.length > free) toast.error(`Up to ${MAX_CHAT_ATTACHMENTS} videos fit in one message.`);
      void videoSession.add(videos.slice(0, Math.max(0, free)))
        .then(added => setVideoIds(previous => [...new Set([...previous, ...added.map(entry => entry.id)])].slice(0, MAX_CHAT_ATTACHMENTS)))
        .catch(() => toast.error('These videos could not be opened.'));
    }
  }, [videoIds.length, isGuest, requestAuthGate, triggerComposerSignal]);

  const [recording, setRecording] = useState<Recording>();
  const [canRecord, setCanRecord] = useState(false);
  useEffect(() => { setCanRecord(canRecordScreen()); }, []);
  useEffect(() => () => { void recording?.stop().catch(() => {}); }, [recording]);
  const addFilesRef = useRef(addFiles);
  addFilesRef.current = addFiles;
  const folderRef = useRef<HTMLInputElement>(null);
  const addFolder = (list: FileList | null) => {
    if (!list?.length) return;
    const kept = keepCollection([...list]);
    if (kept) setFiles(previous => [...previous, kept.note].slice(0, MAX_CHAT_ATTACHMENTS)); else toast.error('There are no photos in this folder.');
  };
  const [meeting, setMeeting] = useState<MeetingRecording>(), [canMeet, setCanMeet] = useState(false);
  useEffect(() => { setCanMeet(canRecordMeeting()); }, []);
  useEffect(() => () => { void meeting?.stop().catch(() => {}); }, [meeting]);
  const startMeeting = useCallback(async () => {
    if (isGuest) { requestAuthGate('upload'); return; }
    try {
      const started = await recordMeeting();
      setMeeting(started);
      if (!started.others) toast('Only your microphone is recorded. To record the others too, share the meeting tab with its sound.');
      void started.ended.then(files => { setMeeting(undefined); if (files.length) { addFilesRef.current(files); if (!draftRef.current.trim()) { const text = 'Write the minutes of this meeting: who said what, decisions, and tasks with names and dates.'; setDraft(text); draftRef.current = text; } } else toast.error('The meeting could not be saved.'); });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) toast.error(error instanceof Error ? error.message : 'The meeting could not be recorded.');
    }
  }, [isGuest, requestAuthGate]);
  const startRecording = useCallback(async () => {
    if (isGuest) { requestAuthGate('upload'); return; }
    try {
      const started = await recordScreen(true);
      setRecording(started);
      void started.ended.then(file => { setRecording(undefined); if (file) addFilesRef.current([file]); else toast.error('The screen recording could not be saved.'); });
    } catch (error) {
      // Closing the browser's own choice of screen is not a fault.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) toast.error(error instanceof Error ? error.message : 'The screen could not be recorded.');
    }
  }, [isGuest, requestAuthGate]);

  const requestFilePicker = useCallback(() => {
    if (isGuest) {
      requestAuthGate('upload');
      return;
    }
    fileRef.current?.click();
  }, [isGuest, requestAuthGate]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      if (incognito) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item?.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }

      if (imageFiles.length > 0) {
        e.preventDefault();
        const dt = new DataTransfer();
        imageFiles.forEach((f) => dt.items.add(f));
        addFiles(dt.files);
        toast.success(imageFiles.length === 1 ? 'Image pasted' : `${imageFiles.length} images pasted`);
        return;
      }

      // A very long passage is attached as a file. Visitors who cannot attach keep it in the box.
      const long = !isGuest && files.length < MAX_CHAT_ATTACHMENTS
        ? pastedTextFile(e.clipboardData?.getData('text/plain') ?? '', files) : undefined;
      if (long) {
        e.preventDefault();
        setFiles((prev) => [...prev, long].slice(0, MAX_CHAT_ATTACHMENTS));
        toast.success('Long text added as a file');
      }
    },
    [addFiles, files, incognito, isGuest]
  );

  // The box is one line until it is being written in, and again once the person leaves it or shrinks it.
  const [composing, setComposing] = useState(false);
  const [shrunk, setShrunk] = useState(false);
  const [tall, setTall] = useState(false);
  const resizeComposer = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxH = composerMaxHeight();
    // An empty box is not measured: a long placeholder in a narrow panel would leave it tall.
    const needed = el.value ? el.scrollHeight : MIN_INPUT_H;
    const open = composing && !shrunk;
    el.style.height = `${open ? Math.max(MIN_INPUT_H, Math.min(needed, maxH)) : MIN_INPUT_H}px`;
    el.style.overflowY = needed > (open ? maxH : MIN_INPUT_H + 8) ? 'auto' : 'hidden';
    setTall(needed > MIN_INPUT_H + 8);
  }, [composing, shrunk]);

  useEffect(() => {
    resizeComposer();
  }, [draft, resizeComposer]);

  // The panel beside the chat opens and closes without the window changing size.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      resizeComposer();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [resizeComposer]);

  useEffect(() => {
    const onResize = () => resizeComposer();
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [resizeComposer]);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const sync = () => {
      document.documentElement.style.setProperty('--xv-chatbar-height', `${el.offsetHeight}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [files.length, draft]);

  const shortcutMatch = !incognito ? draft.match(/(?:^|\s)([@/])([\w-]*)$/) : null;
  const shortcutQuery = shortcutMatch?.[2].toLowerCase() ?? '';
  // AI employees can be named only at the start of a message, which is where they are listed.
  const mentionables = useMentionables(/^\s*@[\w-]*$/.test(draft) && !incognito && (!isGuest || Boolean(PREVIEW_URL)));
  const shortcutActions = shortcutMatch?.[1] === '@'
    ? [
        ...(/^\s*@[\w-]*$/.test(draft) ? mentionables.map(one => ({ key: one.name, label: one.title, description: one.title, group: 'AI employees' })) : []),
        { key: 'files', label: 'Files and folders', description: 'Attach from your device', group: 'Add' },
        { key: 'project', label: 'Current project', description: 'Insert selected repository and branch', group: 'Add' },
        { key: 'browser', label: 'Browser automation', description: 'Prepare an editable browser task', group: 'Xroga workspace' },
        { key: 'goal', label: 'Goal', description: 'Describe an outcome for Xroga to pursue', group: 'Xroga workspace' },
        { key: 'plan', label: 'Plan mode', description: 'Ask for a plan before changes', group: 'Xroga workspace' },
        { key: 'sketch', label: 'Sketch', description: 'Describe a visual concept in your prompt', group: 'Xroga workspace' },
        { key: 'employees', label: 'AI Employees', description: 'Prepare a specialist delegation request', group: 'Xroga workspace' },
        { key: 'plugins', label: 'Connected apps', description: 'Choose an available integration', group: 'Plugins' },
      ].filter(action => action.key.toLowerCase().includes(shortcutQuery) || action.label.toLowerCase().includes(shortcutQuery) || action.group.toLowerCase().includes(shortcutQuery))
    : shortcutMatch?.[1] === '/'
      ? [
          ...COMPOSER_COMMANDS.map(action => ({ key: action.id, label: action.label, description: action.description, group: 'Commands' })),
          ...SLASH_ACTIONS.filter(action => !COMPOSER_COMMANDS.some(command => command.id === action.key)).map(action => ({ key: action.key, label: action.label, description: 'Insert an editable work request', group: 'Tools' })),
          ...COMPOSER_SKILLS.map(action => ({ key: `skill-${action.id}`, label: action.label, description: enabledSkills.includes(action.id) ? 'Enabled · select to disable' : action.description, group: 'Skills' })),
          { key: 'tool-files', label: 'Attach files', description: 'Open the file picker', group: 'Tools' },
          { key: 'tool-apps', label: 'Connected apps', description: 'Choose an available integration', group: 'Tools' },
          { key: 'agent-research', label: 'Research employee', description: 'Prepare a specialist research request', group: 'Agents' },
          { key: 'agent-content', label: 'Content employee', description: 'Prepare a specialist content request', group: 'Agents' },
          { key: 'usage', label: 'Usage and billing', description: 'Open your plan and usage', group: 'Account' },
        ].filter(action => action.key.includes(shortcutQuery) || action.label.toLowerCase().includes(shortcutQuery) || action.group.toLowerCase().includes(shortcutQuery))
      : [];
  function chooseShortcut(key: string) {
    if (!shortcutMatch) return;
    const prefix = draft.slice(0, draft.length - shortcutMatch[0].trimStart().length);
    if (mentionables.some(one => one.name === key)) { const next = `@${key} `; setDraft(next); draftRef.current = next; window.requestAnimationFrame(() => textareaRef.current?.focus()); return; }
    if (key === 'files' || key === 'tool-files') { setDraft(prefix); draftRef.current = prefix; requestFilePicker(); return; }
    if (key === 'plugins' || key === 'tool-apps') { setDraft(prefix); draftRef.current = prefix; setIntegrationsOpen(true); return; }
    if (key.startsWith('skill-')) { setDraft(prefix); draftRef.current = prefix; useComposerToolsStore.getState().toggleSkill(key.slice(6)); window.requestAnimationFrame(() => textareaRef.current?.focus()); return; }
    if (key === 'usage') { router.push('/dashboard#plan-usage'); return; }
    let insertion = '';
    if (key === 'project') {
      const selected = getSelectedRepoContext();
      if (!selected?.repo) { toast('Choose a project first.'); setGithubOpen(true); return; }
      insertion = `${selected.repo}${selected.branch ? ` (${selected.branch})` : ''} `;
    } else if (shortcutMatch[1] === '/') insertion = COMPOSER_COMMANDS.find(action => action.id === key)?.prompt ?? SLASH_ACTIONS.find(action => action.key === key)?.text ?? '';
    else insertion = ({
      browser: 'Use browser automation to inspect or test this site, and report verified evidence: ',
      goal: 'My goal is: ',
      plan: 'Plan this work and ask for approval before changing anything: ',
      sketch: 'Help me turn this visual concept into a clear design brief: ',
      employees: 'Which AI employee capabilities are needed for this outcome, and what can be done with my available tools: ',
    } as Record<string,string>)[key] ?? '';
    if (key === 'agent-research') insertion = 'Prepare a research employee to investigate this topic, cite evidence, and ask before sensitive actions: ';
    if (key === 'agent-content') insertion = 'Prepare a content employee to write and review this deliverable: ';
    const next = `${prefix}${insertion}`;
    setDraft(next);
    draftRef.current = next;
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  return (
    <>
      <WorkingElsewhere />
      <ModelDownloadDialog />
      <OwnVoiceDialog />
      <input ref={folderRef} type="file" multiple hidden aria-hidden="true" tabIndex={-1} {...({ webkitdirectory: '' } as Record<string, string>)} onChange={event => { addFolder(event.target.files); event.target.value = ''; }} />
      <ProjectsQuickPopover open={projectsQuickOpen} onClose={() => setProjectsQuickOpen(false)} anchorRef={projectsButtonRef} />
      <IntegrationsModal open={integrationsOpen} onClose={() => setIntegrationsOpen(false)} anchorRef={pluginsButtonRef}
        onSelect={(plugin) => {
          const scaffold = 'Use the connected ' + plugin.name + ' app for this task: ';
          const next = draftRef.current.trim() ? scaffold + draftRef.current : scaffold;
          setSelectedTool({ label: plugin.name, category: 'Connected app', description: 'Connected app selected. Actual execution still follows your tool permissions.', tone: 'purple', scaffold });
          setDraft(next);
          draftRef.current = next;
          setIntegrationsOpen(false);
          window.setTimeout(() => textareaRef.current?.focus(), 20);
        }}
      />
      <GithubRepoModal
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        onSelect={(t) => {
          const next = draftRef.current + (draftRef.current ? '\n' : '') + t;
          setDraft(next);
          draftRef.current = next;
        }}
      />
      <div className="relative">
        {!isGuest && !incognito ? <ComputerButton /> : null}
        {!isGuest && !incognito ? <ComputerCard /> : null}
        {!incognito && <WorkspaceBrowserProgress operator={browserOperator} prompted={browserPrompted} />}
        {nextStep ? (
          <button
            type="button"
            onClick={takeNextStep}
            title={nextStep}
            className="mb-1 flex max-w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            <kbd className="rounded border border-current px-1 font-terminal text-[10px]">Tab</kbd>
            <span className="truncate">Next: {nextStep}</span>
          </button>
        ) : null}
        <ChatbarShell
          ref={shellRef}
          className={cn(
            'relative',
            incognito && 'xv-chatbar-incognito',
            composerSignal && !incognito && 'xv-chatbar--inner-active',
            (dragOver || uploading || files.length > 0 || videoIds.length > 0) && !incognito && 'xv-chatbar--upload-active'
          )}
          onDragOver={(e: React.DragEvent) => {
            if (incognito) return;
            e.preventDefault();
            if (isGuest) return;
            setDragOver(true);
            triggerComposerSignal(1500);
          }}
          onDragLeave={() => !incognito && setDragOver(false)}
          onDrop={(e: React.DragEvent) => {
            if (incognito) return;
            e.preventDefault();
            setDragOver(false);
            addFiles(e.dataTransfer.files);
          }}
        >
          <ChatBarDragOverlay active={!incognito && dragOver} />

          {shortcutMatch && shortcutActions.length > 0 ? <div className="xv-composer-shortcuts" role="listbox" aria-label={shortcutMatch[1] === '@' ? 'Workspace mentions' : 'Commands, skills, tools and agents'}>
            {shortcutActions.map((action, index) => <div key={action.key}>
              {(index === 0 || shortcutActions[index - 1].group !== action.group) ? <div className="xv-composer-shortcuts-heading">{action.group}</div> : null}
              <button type="button" role="option" aria-selected={index === shortcutIndex % shortcutActions.length}
              onMouseDown={event => event.preventDefault()} onClick={() => chooseShortcut(action.key)}>
              <strong>{shortcutMatch[1]}{action.key}</strong><span>{action.description}</span>
              </button></div>)}
          </div> : null}

          {hydrated && !incognito && (activeArtifactId || artifactSelections.length > 0) ? <div className="flex max-w-full gap-1.5 overflow-x-auto px-3 pt-2" aria-label="Attached artifact context">
            {activeArtifactId ? <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-black/[0.035] px-2.5 py-1 text-[11px] dark:bg-white/[0.05]">Artifact: {activeArtifactTitle ?? activeArtifactId}<button type="button" onClick={clearArtifactContext} aria-label="Remove artifact context"><X className="h-3 w-3" /></button></span> : null}
            {artifactSelections.map((selection) => <span key={selection.blockId} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px]">{selection.label}<button type="button" onClick={() => removeArtifactSelection(selection.blockId)} aria-label={`Remove ${selection.label}`}><X className="h-3 w-3" /></button></span>)}
          </div> : null}

          {!incognito && hydrated && (selectedTool || enabledSkills.length > 0) ? (
            <div className="flex max-w-full flex-wrap gap-1.5 px-3 pt-2" aria-label="Selected composer tools">
              {selectedTool?.label ? <ComposerToolChip
                label={selectedTool.label}
                category={selectedTool.category ?? 'Selected action'}
                description={selectedTool.description ?? 'An editable instruction attached to this draft.'}
                tone={selectedTool.tone ?? 'blue'}
                onRemove={() => {
                  const next = draftRef.current.startsWith(selectedTool.scaffold)
                    ? draftRef.current.slice(selectedTool.scaffold.length).trimStart()
                    : draftRef.current;
                  setDraft(next);
                  draftRef.current = next;
                  setSelectedTool(null);
                  textareaRef.current?.focus();
                }}
              /> : null}
              {enabledSkills.map(id => {
                const skill = COMPOSER_SKILLS.find(item => item.id === id);
                return skill ? <ComposerToolChip key={id} label={skill.label} category="Active skill"
                  description={skill.description} tone={id === 'plan-first' ? 'orange' : id === 'tests-first' ? 'green' : id === 'no-secrets' ? 'red' : 'purple'}
                  onRemove={() => useComposerToolsStore.getState().toggleSkill(id)} /> : null;
              })}
            </div>
          ) : null}

          {/* The toolbar row above the input is gone.
              It carried Black Hole, Integrations, GitHub and Vercel as chips and
              scrolled horizontally on a phone, which is what made the composer feel
              crowded. Attach and connectors moved into the `+` menu where a composer
              normally puts them, and the remaining controls sit on the single bottom
              row, so the resting bar is the input plus one line of controls. */}

          {!incognito && <VideoShelf ids={videoIds} onRemove={id => setVideoIds(previous => previous.filter(item => item !== id))} />}

          {!incognito && (
          <ChatBarFileGrid
            files={files}
            onRemove={(i) => setFiles((prev) => prev.filter((_, j) => j !== i))}
            onRename={(i, name) =>
              setFiles((prev) => prev.map((f, j) => (j === i ? renameFile(f, name) : f)))
            }
            onApplyStyle={(file, stylePrompt) => void applyStyleFromFile(file, stylePrompt)}
          />
          )}

          {recording ? <div role="status" className="flex items-center gap-2 px-3 pt-2 text-xs">
            <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> Recording your screen
            <button type="button" className="rounded-md border px-2 py-1 font-medium" onClick={() => void recording.stop().catch(() => {})}>Stop and attach</button>
          </div> : null}
          {meeting ? <div role="status" className="flex flex-wrap items-center gap-2 px-3 pt-2 text-xs">
            <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" /> Recording the meeting{meeting.others ? '' : ' (microphone only)'}. Make sure everyone knows and agrees.
            <button type="button" className="rounded-md border px-2 py-1 font-medium" onClick={() => void meeting.stop().catch(() => {})}>Stop and attach</button>
          </div> : null}
          <form ref={formRef} onSubmit={handleSubmit} className="px-2 sm:px-2.5 py-0.5 sm:py-1 xv-chatbar-input-form">
            <ChatBarInputRow
              arrowSend={!incognito}
              uploading={uploading}
              onUploadClick={requestFilePicker}
              hideUpload
              leadingExtras={
                !incognito ? (
                  <div className="xv-chatbar-primary-tools">
                    <ChatBarActionsMenu
                      plusIcon={!incognito}
                      className="shrink-0"
                      disabled={loading}
                      onAddFiles={requestFilePicker}
                      onRecordMeeting={canMeet && !meeting && !recording ? () => void startMeeting() : undefined}
                      onAddFolder={() => { if (isGuest) requestAuthGate('upload'); else folderRef.current?.click(); }}
                      onRecordScreen={canRecord && !recording && !meeting ? () => void startRecording() : undefined}
                    /* Same dialog the removed pill opened, same event dispatched — the
                       trigger moved into the menu, the behaviour did not change. */
                    onOpenIntegrations={() => {
                      if (isGuest) {
                        requestAuthGate('integration');
                        return;
                      }
                      dispatchCompanionEvent({ type: 'integration_connecting', message: 'Opening your authorised integrations.', source: 'runtime' });
                      setIntegrationsOpen(true);
                    }}
                      onOpenProjects={() => {
                         if (isGuest) { requestAuthGate('integration'); return; }
                         setIntegrationsOpen(false);
                         setProjectsQuickOpen(true);
                       }}
                      connectorsNeedingAttention={[githubConnected, vercelConnected].filter((c) => !c).length}
                      onInsert={(text, options) => {
                      // Fills the composer and focuses it. Deliberately not auto-sent:
                      // these are scaffolds the user finishes, and sending a
                      // half-written prompt would burn a real run.
                      const next = draftRef.current.trim() ? `${text}${draftRef.current}` : text;
                      setSelectedTool(options?.label ? { ...options, scaffold: text } : null);
                      setDraft(next);
                      draftRef.current = next;
                      window.setTimeout(() => {
                        const textarea = textareaRef.current;
                        if (!textarea) return;
                        textarea.focus();
                        if (options?.highlight && options.selectionLength) {
                          textarea.dataset.insertHighlight = options.highlight;
                          textarea.setSelectionRange(0, options.selectionLength);
                        }
                      }, 20);
                      }}
                    />
                    <button ref={projectsButtonRef} type="button" className={startStyles.tool} aria-label="Projects" aria-expanded={projectsQuickOpen} aria-haspopup="dialog" onClick={() => {
                       if (isGuest) { requestAuthGate('integration'); return; }
                       setIntegrationsOpen(false);
                       setProjectsQuickOpen(open => !open);
                     }}><Folder aria-hidden="true" /><span>Projects</span></button>
                    <button ref={pluginsButtonRef} type="button" className={startStyles.tool} aria-label="Connect Apps" aria-expanded={integrationsOpen} aria-haspopup="dialog" onClick={() => {
                       if (isGuest) { requestAuthGate('integration'); return; }
                       setProjectsQuickOpen(false);
                       setIntegrationsOpen(open => !open);
                     }}><Puzzle aria-hidden="true" /><span>Connect Apps</span></button>
                    {!isGuest ? <ModeMenu /> : null}
                  </div>
                ) : null
              }
              hideMicrophone
              hints={hints}
              trailingExtras={
                <XrogaVoiceControl
                  key={`${workspaceIdentity.status}:${workspaceIdentity.userId}:${sessionId}:${projectId}:${incognito}:${voiceEpoch}`}
                  disabled={sessionRestoring}
                  onVoiceDraft={handleVoiceDraft}
                />
              }
              onTranscript={handleVoiceDraft}
              surface={incognito ? 'incognito' : 'dashboard'}
              compactGo={!!draft.trim()}
              // One button: while something runs it is Stop, and as soon as a next message is written it is the arrow that sends it.
              sendState={nextWritten ? 'idle' : sendState}
              stopping={(loading || building) && !nextWritten}
              onStop={() => {
                stop();
                buildsHere.split(' ').filter(Boolean).forEach(builds.stop);
                setSendState('idle');
              }}
            >
              <div className="relative min-w-0 w-full flex-1">
              {composing && tall ? <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShrunk((was) => !was)}
                aria-label={shrunk ? 'Enlarge the message box' : 'Minimize the message box'} title={shrunk ? 'Enlarge' : 'Minimize'}
                className="absolute right-0 top-0 z-10 rounded-md bg-[var(--card,transparent)] px-1.5 text-xs leading-5 text-[var(--muted)] hover:text-[var(--foreground)]">{shrunk ? '\u25B4' : '\u25BE'}</button> : null}
              <textarea
                ref={textareaRef}
                data-terminal-composer=""
                dir="auto"
                data-draft-owner={hydrated ? (workspaceIdentity.status === 'guest' ? 'guest' : workspaceIdentity.userId ?? '') : ''}
                data-draft-session={hydrated ? sessionId : ''}
                data-draft-project={hydrated ? projectId ?? '' : ''}
                data-draft-restoring={String(!hydrated || sessionRestoring)}
                value={draft}
                onChange={(e) => {
                  const next = e.target.value;
                  setComposing(true);
                  setShrunk(false);
                  delete e.currentTarget.dataset.insertHighlight;
                  if (selectedTool && !next.startsWith(selectedTool.scaffold)) setSelectedTool(null);
                  setDraft(next);
                  draftRef.current = next;
                  triggerComposerSignal(900);
                }}
                onFocus={() => { setComposing(true); setShrunk(false); dispatchCompanionEvent({ type: 'composer_focused', source: 'runtime' }); }}
                onBlur={() => setComposing(false)}
                onClick={() => setShrunk(false)}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  composingRef.current = false;
                  const next = e.currentTarget.value;
                  setDraft(next);
                  draftRef.current = next;
                }}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (composingRef.current || (e.nativeEvent as KeyboardEvent).isComposing) return;
                  if (shortcutMatch && shortcutActions.length > 0) {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setShortcutIndex(index => (index + (e.key === 'ArrowDown' ? 1 : shortcutActions.length - 1)) % shortcutActions.length); return; }
                    if (e.key === 'Escape') { e.preventDefault(); setDraft(draft.slice(0, -shortcutMatch[0].trimStart().length)); return; }
                    if (e.key === 'Enter') { e.preventDefault(); chooseShortcut(shortcutActions[shortcutIndex % shortcutActions.length].key); return; }
                  }
                  if (e.key === 'Tab' && !e.shiftKey && nextStep && !draftRef.current) { e.preventDefault(); takeNextStep(); return; }
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    if (draftRef.current.trim()) void handleSubmit(e, true);
                    return;
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e, false);
                  }
                }}
                placeholder={incognito ? 'Type a private message…' : COMPOSER_PLACEHOLDERS[0]}
                aria-label="Message Xroga"
                rows={1}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                className={cn(
                  'xv-chatbar-composer w-full pr-2 py-2 rounded-xl resize-none min-h-[34px]',
                  incognito ? 'pl-3 text-white placeholder:text-white/45' : 'pl-3 text-[var(--foreground)] placeholder:text-[var(--muted)]',
                  'bg-transparent focus:outline-none text-sm font-terminal leading-[20px]',
                  !loading && !draft && 'cursor-blink'
                )}
              />
              </div>
            </ChatBarInputRow>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*,audio/*,.mp4,.mov,.webm,.pdf,.txt,.md,.csv,.tsv,.ofx,.qfx,.qif,.sta,.mt940,.json,.jsonl,.docx,.xlsx,.pptx,.odt,.odp,.ods,.epub,.rtf,.zip,.cube,.srt,.vtt,.ass,.ssa,.glb,.gltf,.stl,.obj,.ply,.3mf,.fbx,.blend,.usdz,.usda,.usd,.vox,.step,.stp,.dae,.log,.ts,.tsx,.js,.jsx,.mjs,.cjs,.vue,.svelte,.html,.css,.scss,.py,.ipynb,.rb,.php,.java,.kt,.swift,.go,.rs,.c,.cc,.cpp,.h,.hpp,.cs,.dart,.lua,.r,.scala,.sql,.sh,.ps1,.yaml,.yml,.toml,.ini,.xml,.graphql,.proto,.tf,.sol,application/zip,application/pdf,text/plain,text/markdown,text/csv,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
              disabled={incognito || isGuest}
            />
          </form>
        </ChatbarShell>
        {!isGuest && !incognito ? <UsageMeter /> : null}
      </div>
    </>
  );
}
