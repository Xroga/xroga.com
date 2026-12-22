/**
 * What goes with a build request: the files attached to it, and what was said in the chat before it, so that
 * "build that" and a dashboard of figures fetched a moment ago have their content.
 */
import type { Given, Need, OtherBuild } from './loop';

export function givenWithBuild(
  history: ReadonlyArray<{ role: string; content: string }> = [],
  attachments?: ReadonlyArray<{ url: string; name?: string; mimeType?: string }>,
  /** What an earlier build in this chat was and made, so the builder knows what the chat has already produced. */
  built?: (id: string) => string | undefined,
  /** The other builds of this chat with their files, so a request such as "add the game to the website" can use the real code. */
  others: readonly OtherBuild[] = [],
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
  const files = (attachments ?? []).filter((file) => file.url.startsWith('data:')).slice(0, 25).map(({ url, name, mimeType }) => ({ url, name, mimeType }));
  const usable = others.filter((other) => Object.keys(other.files).length);
  const listed = usable.length ? `Other builds made in this chat. They are separate projects: change one only when the request is about it. To use code from one (for example to combine it into this build), read its files with need lines such as "read: ${usable[0]!.name}/${Object.keys(usable[0]!.files)[0]}", then write what this build needs into its own files.\n${usable.map((other) => `- ${other.name}: ${Object.keys(other.files).slice(0, 40).join(', ')}`).join('\n')}` : '';
  const material = [said ? `Earlier in this chat:\n${said}` : '', listed].filter(Boolean).join('\n\n');
  return material || files.length ? { ...(material ? { material } : {}), ...(files.length ? { attachments: files } : {}), ...(usable.length ? { others: usable } : {}) } : undefined;
}

/**
 * Answers the reads of another build of this chat from the browser, as notes to read, never as files of this build. What
 * is left goes to the server as usual; nothing is asked of it when nothing is left.
 */
export function readFromOtherBuilds(need: Need, others: readonly OtherBuild[] = []): { rest: Need | undefined; notes: string } {
  const local: string[] = [];
  const read = need.read.filter((path) => {
    const other = others.find((candidate) => path.startsWith(candidate.name + '/'));
    if (!other) return true;
    const file = path.slice(other.name.length + 1);
    local.push(other.files[file] !== undefined
      ? `File ${file} of ${other.name}, another build in this chat (read only; copy what is needed into this build):\n\`\`\`\n${other.files[file]}\n\`\`\``
      : `${other.name} has no file ${file}. Its files: ${Object.keys(other.files).join(', ')}`);
    return false;
  });
  const rest = { ...need, read };
  const anything = rest.read.length || rest.search.length || rest.web.length || rest.app?.length || rest.docs?.length || rest.open?.length || rest.skill?.length;
  return { rest: anything ? rest : undefined, notes: local.join('\n\n') };
}
