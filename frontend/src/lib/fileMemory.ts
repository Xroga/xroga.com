import { isTable } from './documents';

/** The words of files attached earlier in this conversation, kept only while the page is open. A follow-up question
 * sends them with the earlier turn they belonged to, so the answer can still read them. */
export type ReadFile = { name: string; text: string };

const SENT_CHARS = 300_000;
const memory = new Map<string, ReadFile[]>();
type SentFile = { url: string; name?: string; mimeType?: string };
const tables = new Map<string, SentFile[]>();
/** One request's room for files, as they are sent. */
const TABLE_CHARS = 20_000_000;
/** Tells the answer that this file's whole table can still be calculated from. */
export const KEPT_DATA_MARK = '[[table-kept]]';
/** The answer's way to ask for it. */
export const CALCULATE_MARK = '[[calculate]]';

/** The tables sent with a question stay in this page, so a later question can be calculated from every row too. */
export function rememberTables(messageId: string, files: readonly SentFile[] | undefined): void {
  const sent = (files ?? []).filter(file => isTable(file.name ?? ''));
  if (sent.length) tables.set(messageId, sent);
  let room = TABLE_CHARS;
  for (const [id, kept] of [...tables].reverse()) { room -= kept.reduce((sum, file) => sum + file.url.length, 0); if (room < 0) tables.delete(id); }
}

/** The tables of these messages, newest first, without two of the same name. */
export function keptTables(messages: ReadonlyArray<{ id: string }>): SentFile[] {
  const names = new Set<string>();
  return [...messages].reverse().flatMap(message => tables.get(message.id) ?? []).filter(file => !names.has(file.name!) && names.add(file.name!));
}

export const withoutKeptMark = <T extends { content: string }>(history: readonly T[]): T[] =>
  history.map(turn => ({ ...turn, content: turn.content.split(KEPT_DATA_MARK).join('') }));
const VIDEO_FILES = /^video[ -]/i;

export function rememberFiles(messageId: string, files: unknown): void {
  if (!Array.isArray(files)) return;
  const kept = files.filter((file): file is ReadFile => typeof file?.name === 'string' && typeof file?.text === 'string'
    && Boolean(file.text.trim()) && !VIDEO_FILES.test(file.name));
  if (kept.length) memory.set(messageId, kept);
}

/** Each earlier question with the files it carried. The newest files are included first, up to a fixed size. */
export function withRememberedFiles<T extends { id: string; role: string; content?: string }>(messages: readonly T[]): Array<T & { content: string }> {
  let room = SENT_CHARS;
  const out = messages.map(message => ({ ...message, content: message.content ?? '' }));
  for (let i = out.length - 1; i >= 0; i -= 1) {
    const message = out[i]!;
    const files = message.role === 'user' ? memory.get(message.id) : undefined;
    if (!files) continue;
    for (const file of files) {
      if (room <= 0) break;
      const text = file.text.slice(0, room);
      room -= text.length;
      message.content += `\n\nAttached file "${file.name}":${tables.get(message.id)?.some(table => table.name === file.name) ? ` ${KEPT_DATA_MARK}` : ''}\n${text}`;
    }
  }
  return out;
}
