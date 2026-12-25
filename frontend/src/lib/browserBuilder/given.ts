/**
 * What goes with a build request: the files attached to it, and what was said in the chat before it, so that
 * "build that" and a dashboard of figures fetched a moment ago have their content.
 */
import type { Given } from './loop';

export function givenWithBuild(
  history: ReadonlyArray<{ role: string; content: string }> = [],
  attachments?: ReadonlyArray<{ url: string; name?: string; mimeType?: string }>,
  /** What an earlier build in this chat was and made, so the builder knows what the chat has already produced. */
  built?: (id: string) => string | undefined,
): Given | undefined {
  const kept = history
    .map(({ role, content }) => ({ role, content: content.replace(/```xroga-build\s*([^\s`]*)\s*```/g, (_all, id: string) => (built?.(id) ? `(${built(id)})` : '')).trim() }))
    .filter((message) => message.content);
  // The latest turns, and the very first one: the first message of a chat usually holds the requirements that still
  // bind (a style, a language, what not to use), which the last few turns no longer repeat.
  const said = (kept.length > 6 ? [kept[0]!, ...kept.slice(-5)] : kept)
    .map((message) => `${message.role === 'user' ? 'Person' : 'Xroga'}: ${message.content.slice(0, 5_000)}`)
    .join('\n\n')
    .slice(-30_000);
  // Only files held as data are sent; the server never fetches an address given as a file.
  const files = (attachments ?? []).filter((file) => file.url.startsWith('data:')).slice(0, 8).map(({ url, name, mimeType }) => ({ url, name, mimeType }));
  return said || files.length ? { ...(said ? { material: `Earlier in this chat:\n${said}` } : {}), ...(files.length ? { attachments: files } : {}) } : undefined;
}
