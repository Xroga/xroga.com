/**
 * Puts every saved chat of the account onto this device and proves it is there: each server message is read back from the
 * device and compared, with a SHA-256 over both sides. Nothing on the server is changed or removed, and nothing already on
 * the device is written over. A server copy may only ever be considered for removal after this says complete.
 */
import type { ChatArchiveEntry } from './chatArchive';

export interface ServerChat { id: string; title?: string; prompt?: string; preview?: string; messages?: unknown; created_at?: string }
export interface DeviceCopyReport {
  chats: number; messages: number; verified: number; complete: boolean; serverSha256: string; deviceSha256: string;
  /** Chats with messages that are missing from this device or read differently there. */
  unmatched: Array<{ chat: string; messages: number }>;
}
type Message = ChatArchiveEntry['messages'][number];
export interface DeviceArchive { all(): Promise<ChatArchiveEntry[]>; put(entries: ChatArchiveEntry[]): Promise<boolean> }

const messagesOf = (row: ServerChat): Message[] => (Array.isArray(row.messages) ? row.messages as Message[] : []);
const line = (chat: string, message: Message) => JSON.stringify([chat, message.id, message.role, message.content]);
const sha256 = async (lines: string[]) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([...lines].sort().join('\n')))),
  byte => byte.toString(16).padStart(2, '0')).join('');

function joined(row: ServerChat, mine: ChatArchiveEntry | undefined): ChatArchiveEntry | undefined {
  const theirs = messagesOf(row);
  const have = new Map((mine?.messages ?? []).map(message => [message.id, message]));
  // A reply this device only holds as an empty placeholder is finished from the server's; anything it does hold is kept.
  const finished = (message: Message) => { const held = have.get(message.id); return held && (held.content || !message.content) ? held : message; };
  if (mine && theirs.every(message => finished(message) === have.get(message.id))) return undefined;
  const onServer = new Set(theirs.map(message => message.id));
  const messages = [...theirs.map(finished), ...(mine?.messages ?? []).filter(message => !onServer.has(message.id))];
  return mine ? { ...mine, messages } : {
    id: row.id, title: row.title ?? '', prompt: row.prompt ?? '', preview: row.preview ?? '', messages,
    userMessageId: messages.find(message => message.role === 'user')?.id ?? '', assistantMessageId: messages.find(message => message.role === 'assistant')?.id,
    createdAt: row.created_at ?? '',
  };
}

export async function copyChatsToDevice(page: (from: number, size: number) => Promise<ServerChat[]>, device: DeviceArchive, size = 100): Promise<DeviceCopyReport> {
  const rows: ServerChat[] = [];
  for (let from = 0; ; from += size) {
    const got = await page(from, size);
    rows.push(...got);
    const kept = new Map((await device.all()).map(entry => [entry.id, entry]));
    const changed = got.map(row => joined(row, kept.get(row.id))).filter((entry): entry is ChatArchiveEntry => !!entry);
    if (changed.length) await device.put(changed);
    if (got.length < size) break;
  }
  // Read back from the device: what was only written is not yet proven.
  const back = new Map((await device.all()).map(entry => [entry.id, new Map(entry.messages.map(message => [message.id, message]))]));
  const server: string[] = [], here: string[] = [], unmatched: DeviceCopyReport['unmatched'] = [];
  let messages = 0, verified = 0;
  for (const row of rows) {
    let missed = 0;
    for (const message of messagesOf(row)) {
      messages += 1;
      const expected = line(row.id, message);
      server.push(expected);
      const found = back.get(row.id)?.get(message.id);
      if (found) here.push(line(row.id, found));
      if (found && line(row.id, found) === expected) verified += 1; else missed += 1;
    }
    if (missed) unmatched.push({ chat: row.id, messages: missed });
  }
  const [serverSha256, deviceSha256] = await Promise.all([sha256(server), sha256(here)]);
  return { chats: rows.length, messages, verified, unmatched, serverSha256, deviceSha256, complete: verified === messages && serverSha256 === deviceSha256 };
}
