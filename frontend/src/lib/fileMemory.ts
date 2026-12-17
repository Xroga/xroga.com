/** The words of files attached earlier in this conversation, kept only while the page is open. A follow-up question
 * sends them with the earlier turn they belonged to, so the answer can still read them. */
export type ReadFile = { name: string; text: string };

const SENT_CHARS = 300_000;
const memory = new Map<string, ReadFile[]>();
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
      message.content += `\n\nAttached file "${file.name}":\n${text}`;
    }
  }
  return out;
}
