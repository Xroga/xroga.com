/**
 * What goes with a build request: the files attached to it, and what was said in the chat before it, so that
 * "build that" and a dashboard of figures fetched a moment ago have their content.
 */
import type { Given } from './loop';
import { recall } from './recall';

/** What the server accepts for one file, as it is sent. */
const LARGEST = 7_900_000;

export function givenWithBuild(
  history: ReadonlyArray<{ role: string; content: string }> = [],
  attachments?: ReadonlyArray<{ url: string; name?: string; mimeType?: string }>,
  /** What an earlier build in this chat was and made, so the builder knows what the chat has already produced. */
  built?: (id: string) => string | undefined,
  /** The new request: older turns that bear on it come back even when they are far up the chat. */
  request = '',
): Given | undefined {
  const kept = history
    .map(({ role, content }) => ({ role, content: content.replace(/```xroga-build\s*([^\s`]*)\s*```/g, (_all, id: string) => (built?.(id) ? `(${built(id)})` : '')).trim() }))
    .filter((message) => message.content);
  // The latest turns, the very first one (it usually holds the requirements that still bind: a style, a language,
  // what not to use) and any older turn that shares the new request's distinctive words.
  const said = recall(kept, (message) => message.content, request, 5)
    .map((message) => `${message.role === 'user' ? 'Person' : 'Xroga'}: ${message.content.slice(0, 5_000)}`)
    .join('\n\n')
    .slice(-30_000);
  // Only files held as data are sent; the server never fetches an address given as a file.
  const held = (attachments ?? []).filter((file) => file.url.startsWith('data:'));
  const files = held.filter((file) => file.url.length <= LARGEST).slice(0, 8).map(({ url, name, mimeType }) => ({ url, name, mimeType }));
  // One file over the limit used to refuse the whole build; now the rest goes on and the builder says which was left out.
  const left = held.filter((file) => file.url.length > LARGEST).map((file) => file.name ?? 'a file');
  const material = [said && `Earlier in this chat:\n${said}`, left.length && `These attached files are too large to read for a build, so say that and do not guess what they hold: ${left.join(', ')}.`].filter(Boolean).join('\n\n');
  return material || files.length ? { ...(material ? { material } : {}), ...(files.length ? { attachments: files } : {}) } : undefined;
}
