/**
 * A build whose files or request hold a secret key could not be worked on at all: the check on what is sent to the model
 * refuses the whole step, so the very repair that would take the key out never ran. The model is shown a mark in place
 * of each key instead, and a mark it leaves in a file is turned back into what was there.
 */
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { replaceSecrets } from '../security/secretRules.js';
import { withoutCredentialLines } from './safeContext.js';

const MARK = /<hidden-key-(\d+)>/g;

const NOTE = '\n\n(Secret keys in the files are shown as marks such as <hidden-key-1>. Copy a mark exactly where it stays. To take a key out of the code, replace its mark with a setting read on the server.)';

export interface HiddenKeys<T> { step: T; restore: (files: Record<string, string>) => Record<string, string>;
  /** Rules and edits for files the model was not shown whole are written into them, so a mark in one becomes what it stands for as well. */
  restoreReply: <R extends { everywhere?: { rewrites: Array<{ search: string; replace: string; only?: string[] }>; edits?: Array<{ path: string; search: string; replace: string }> } }>(reply: R) => R }

export function hideKeys<T extends object>(step: T): HiddenKeys<T> {
  const held: string[] = [], known = new Map<string, number>();
  const mark = (value: string) => {
    if (!known.has(value)) { known.set(value, held.length); held.push(value); }
    return `<hidden-key-${known.get(value)! + 1}>`;
  };
  // Word by word after the known formats, for what only the outgoing check itself recognises; and only in the lines that
  // hold it, since asking about every word of a long file takes a second in which the server does nothing else.
  const byWord = (text: string) => text.replace(/(\bBearer\s+)?([^\s"'`<>=,;(){}]+)/gi, (whole, bearer: string | undefined, word: string) => (containsCredentialSecretText(whole) ? (bearer ?? '') + mark(word) : whole));
  // The check reads the server's own settings each time, so it is asked about halves until the line is found, not about every line.
  const byLine = (lines: string[]): string[] => {
    if (!containsCredentialSecretText(lines.join('\n'))) return lines;
    if (lines.length === 1) return [byWord(lines[0]!)];
    const half = lines.length >> 1;
    return [...byLine(lines.slice(0, half)), ...byLine(lines.slice(half))];
  };
  const inFile = (text: string) => {
    if (!containsCredentialSecretText(text)) return text;
    const first = replaceSecrets(text, (_found, value) => mark(value));
    if (!containsCredentialSecretText(first)) return first;
    const lines = byLine(first.split('\n')).join('\n');
    return containsCredentialSecretText(lines) ? byWord(lines) : lines;
  };
  const visit = (value: unknown, key = ''): unknown => {
    // Parts of long files are read as notes and changed from there, so a key in them is a mark that can be put back, as in a file.
    if (typeof value === 'string') return withoutCredentialLines(key === 'notes' ? inFile(value) : value);
    if (Array.isArray(value)) return value.some((item) => typeof item === 'string' && containsCredentialSecretText(item)) ? value.map((item) => visit(item)) : value;
    if (key === 'files' && value && typeof value === 'object') return !containsCredentialSecretText(`\n${Object.values(value).join('\n')}`) ? value : Object.fromEntries(Object.entries(value).map(([path, body]) => [path, inFile(body as string)]));
    return value;
  };
  const shown = Object.fromEntries(Object.entries(step).map(([key, value]) => [key, key === 'attachments' || key === 'attempt' || key === 'picture' ? value : visit(value, key)])) as T;
  if (held.length && 'request' in shown) (shown as { request: string }).request += NOTE;
  const back = (text: string) => text.replace(MARK, (whole, number: string) => held[Number(number) - 1] ?? whole);
  return {
    step: shown,
    restore: (files) => (held.length ? Object.fromEntries(Object.entries(files).map(([path, body]) => [path, back(body)])) : files),
    restoreReply: (reply) => (held.length && reply.everywhere
      ? { ...reply, everywhere: { ...reply.everywhere, rewrites: reply.everywhere.rewrites.map((rule) => ({ ...rule, search: back(rule.search), replace: back(rule.replace), ...(rule.only ? { only: rule.only.map(back) } : {}) })),
        ...(reply.everywhere.edits ? { edits: reply.everywhere.edits.map((edit) => ({ ...edit, search: back(edit.search), replace: back(edit.replace) })) } : {}) } } : reply),
  };
}
