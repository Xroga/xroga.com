import type { ChatMessage } from '@/context/TerminalChatContext';
import { getSelectedRepoContext } from '@/lib/repoContext';
import { lightCopy, messagesForStorage, safeStorageSet } from '@/lib/storageSafe';
import { allArchiveEntries, deleteArchiveEntry, putArchiveEntries } from '@/lib/chatArchiveStore';

const KEY = 'xroga_chat_archive';
/** Characters the quick list in localStorage may use of the browser's roughly 5 MB. It is a cache: every chat is also kept whole in the local database (chatArchiveStore), and none is dropped. */
const ARCHIVE_SHARE = 1_500_000;

export interface ChatArchiveEntry {
  id: string;
  title: string;
  prompt: string;
  preview: string;
  messages: ChatMessage[];
  userMessageId: string;
  assistantMessageId?: string;
  githubRepoName?: string;
  githubRepoUrl?: string;
  createdAt: string;
}

let copied = false;

export function loadChatArchive(): ChatArchiveEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatArchiveEntry[];
    if (!Array.isArray(parsed)) return [];
    // Chats saved before the local database existed are copied into it once; the copy is repeatable and removes nothing.
    if (!copied && parsed.length) void putArchiveEntries(parsed).then((done) => { copied = done; });
    return parsed;
  } catch {
    return [];
  }
}

function save(entries: ChatArchiveEntry[]) {
  if (typeof window === 'undefined') return;
  const slim = entries.slice(0, 200).map((e) => ({
    ...e,
    messages: lightCopy(messagesForStorage(e.messages)),
  }));
  // The browser keeps about 5 MB for everything Xroga saves here, so this copy never takes more than its share. The newest
  // chats are kept; when a write is still refused, the oldest local copies go first until it fits.
  let keep = slim;
  let json = JSON.stringify(keep);
  while (keep.length > 1 && json.length > ARCHIVE_SHARE) { keep = keep.slice(0, Math.ceil(keep.length * 0.8)); json = JSON.stringify(keep); }
  while (!safeStorageSet(localStorage, KEY, json) && keep.length > 1) { keep = keep.slice(0, Math.ceil(keep.length / 2)); json = JSON.stringify(keep); }
}

export function archiveChatTurn(opts: {
  prompt: string;
  messages: ChatMessage[];
  userMessageId: string;
  assistantMessageId?: string;
}) {
  const preview =
    opts.messages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.content)
      .join(' ')
      .slice(0, 160) || opts.prompt.slice(0, 160);

  const selectedRepo = getSelectedRepoContext();
  const entry: ChatArchiveEntry = {
    id: `chat-${opts.userMessageId}`,
    title: opts.prompt.slice(0, 48) || 'Chat',
    prompt: opts.prompt,
    preview,
    messages: opts.messages,
    userMessageId: opts.userMessageId,
    assistantMessageId: opts.assistantMessageId,
    githubRepoName: selectedRepo?.repo,
    githubRepoUrl: selectedRepo?.repo ? `https://github.com/${selectedRepo.repo}` : undefined,
    createdAt: new Date().toISOString(),
  };

  // The whole chat is kept in the local database first; the quick list below may be trimmed, this copy never is.
  void putArchiveEntries([{ ...entry, messages: messagesForStorage(entry.messages) }]);
  const existing = loadChatArchive().filter((e) => e.id !== entry.id);
  save([entry, ...existing]);
  return entry;
}

/** Every saved chat on this computer: the whole local database and the quick list, newest first. */
export async function loadFullChatArchive(): Promise<ChatArchiveEntry[]> {
  const kept = new Map<string, ChatArchiveEntry>();
  for (const entry of await allArchiveEntries()) kept.set(entry.id, entry);
  for (const entry of loadChatArchive()) if (!kept.has(entry.id)) kept.set(entry.id, entry);
  return [...kept.values()].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** Only the person's own delete removes a chat. */
export function removeChatArchiveEntry(id: string) {
  void deleteArchiveEntry(id);
  save(loadChatArchive().filter((e) => e.id !== id));
}

export function findChatArchiveByMessageId(messageId: string): ChatArchiveEntry | undefined {
  return loadChatArchive().find(
    (e) => e.userMessageId === messageId || e.assistantMessageId === messageId,
  );
}

/** Chats section: conversations, reports, documents — not image/video/build projects. */
export function isChatSectionArchive(prompt: string): boolean {
  const p = prompt.toLowerCase();
  if (/\b(generate|create|make|draw|design)\b.{0,40}\b(image|picture|photo|logo|icon|thumbnail|poster|banner)\b/i.test(prompt)) {
    return false;
  }
  if (/\b(video|clip|animation|movie|film|reel)\b/i.test(p) && /\b(generate|create|make|produce|render)\b/i.test(p)) {
    return false;
  }
  if (/\b(website|web app|landing page|saas|store|shop|game|software|mobile app)\b/i.test(p) && /\b(build|create|make|generate|deploy)\b/i.test(p)) {
    return false;
  }
  return true;
}
