/**
 * What goes with a build request: the files attached to it, and what was said in the chat before it, so that
 * "build that" and a dashboard of figures fetched a moment ago have their content.
 */
import type { Given, Need, OtherBuild } from './loop';
import { RULES_NOTE, standingRules } from '../standingRules';

/** What the server accepts for one file, as it is sent. */
const LARGEST = 7_900_000;
/** What it accepts for all of them together, beside the files of the build. */
const TOGETHER = 8_400_000;
const MOST_FILES = 25;

export function givenWithBuild(
  history: ReadonlyArray<{ role: string; content: string }> = [],
  attachments?: ReadonlyArray<{ url: string; name?: string; mimeType?: string }>,
  /** What an earlier build in this chat was and made, so the builder knows what the chat has already produced. */
  built?: (id: string) => string | undefined,
  /** The other builds of this chat with their files, so a request such as "add the game to the website" can use the real code. */
  others: readonly OtherBuild[] = [],
  /** What the chat holds that can be put into the app itself, already in words. */
  media = '',
): Given | undefined {
  const kept = history
    .map(({ role, content }) => ({ role, content: content.replace(/```xroga-build\s*([^\s`]*)\s*```/g, (_all, id: string) => (built?.(id) ? `(${built(id)})` : '')).trim() }))
    .filter((message) => message.content);
  // The whole conversation: a requirement given once (a style, a language, what not to use) binds however long ago it was said.
  const said = kept.map((message) => `${message.role === 'user' ? 'Person' : 'Xroga'}: ${message.content}`).join('\n\n');
  // Only files held as data are sent; the server never fetches an address given as a file.
  const held = (attachments ?? []).filter((file) => file.url.startsWith('data:'));
  let used = 0;
  const fits = held.filter((file, index) => index < MOST_FILES && file.url.length <= LARGEST && used + file.url.length <= TOGETHER && Boolean(used += file.url.length));
  const files = fits.map(({ url, name, mimeType }) => ({ url, name, mimeType }));
  // One file over the limit used to refuse the whole build; now the rest goes on and the builder says which was left out.
  const left = held.filter((file) => !fits.includes(file)).map((file) => file.name ?? 'a file');
  const usable = others.filter((other) => Object.keys(other.files).length);
  const listed = usable.length ? `Other builds made in this chat. They are separate projects: change one only when the request is about it. To use code from one (for example to combine it into this build), read its files with need lines such as "read: ${usable[0]!.name}/${Object.keys(usable[0]!.files)[0]}", then write what this build needs into its own files.\n${usable.map((other) => `- ${other.name}: ${Object.keys(other.files).slice(0, 40).join(', ')}`).join('\n')}` : '';
  // Said once and meant for good: put first, so a long chat does not bury it.
  const rules = kept.length > 8 ? standingRules(kept.filter((message) => message.role === 'user').map((message) => message.content)) : [];
  const material = [media, rules.length ? `${RULES_NOTE}\n${rules.map((rule) => `- ${rule}`).join('\n')}` : '', said ? `Earlier in this chat:\n${said}` : '', listed, left.length ? `These attached files are too large, or too many, to read for a build, so say that and do not guess what they hold: ${left.join(', ')}.` : ''].filter(Boolean).join('\n\n');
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
  const anything = rest.read.length || rest.search.length || rest.web.length || rest.app?.length || rest.docs?.length || rest.open?.length || rest.skill?.length || rest.database?.length || rest.over?.length;
  return { rest: anything ? rest : undefined, notes: local.join('\n\n') };
}
