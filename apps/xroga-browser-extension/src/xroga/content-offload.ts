/**
 * Large text goes to the server's content store in verified chunks instead of being cut to fit one request. A message part longer than `limit`
 * is replaced by `{ type: 'content_ref', contentId }`; the server resolves it to the full text before the model sees it. The same text sent again
 * (the conversation history is resent every turn) reuses the stored copy. If a text cannot be stored (an older server, a network fault) it is
 * returned unchanged and the caller's normal fitting applies, so a request is never lost to this step.
 */
export const CHUNK_CHARS = 800_000;

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export interface ContentApi {
  begin(): Promise<string>;
  put(contentId: string, index: number, text: string): Promise<void>;
  seal(contentId: string, chunks: number, sha256: string): Promise<void>;
}

/** Stores one text and returns its content id. Chunks go up side by side; the server checks their count and the SHA-256 before it will use them. */
export async function storeText(api: ContentApi, text: string, cache?: Map<string, string>): Promise<string> {
  const sha = await sha256Hex(text);
  const known = cache?.get(sha);
  if (known) return known;
  const id = await api.begin();
  const pieces: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK_CHARS) {
    let end = Math.min(text.length, i + CHUNK_CHARS);
    // Never split a surrogate pair: both halves travel in the same chunk.
    if (end < text.length && text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff) end += 1;
    pieces.push(text.slice(i, end));
    i = end - CHUNK_CHARS;
  }
  await Promise.all(pieces.map((piece, index) => api.put(id, index, piece)));
  await api.seal(id, pieces.length, sha);
  cache?.set(sha, id);
  return id;
}

type Json = Record<string, unknown>;

export async function offloadLargeText(messages: unknown, limit: number, api: ContentApi, cache?: Map<string, string>): Promise<unknown> {
  if (!Array.isArray(messages)) return messages;
  const ref = async (text: string): Promise<Json | undefined> => {
    try { return { type: 'content_ref', contentId: await storeText(api, text, cache) }; } catch { return undefined; }
  };
  return Promise.all((messages as Json[]).map(async message => {
    const content = message.content;
    if (typeof content === 'string' && content.length > limit && message.role !== 'system') {
      const stored = await ref(content);
      return stored ? { ...message, content: [stored] } : message;
    }
    if (Array.isArray(content)) {
      const parts = await Promise.all((content as Json[]).map(async part =>
        part && part.type === 'text' && typeof part.text === 'string' && part.text.length > limit ? (await ref(part.text)) ?? part : part));
      return { ...message, content: parts };
    }
    return message;
  }));
}
