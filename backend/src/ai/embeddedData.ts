import { createHash } from 'node:crypto';

/**
 * Pictures and fonts kept inside a file as long base64 text say nothing to the model, yet fill its request and are slow
 * to repeat. The model sees a short name in their place, and every such name in its reply is put back as the data it
 * stands for, so an edit, a whole file and a copy to another place all keep the picture. (Repomix shortens such text for
 * reading only, MIT; written here so that nothing is lost.)
 */
const DATA = /(;base64,)([A-Za-z0-9+/]{1000,}={0,2})/g;
const NAME = /\[embedded-[0-9a-f]{12}\]/g;
const nameOf = (data: string) => `[embedded-${createHash('sha256').update(data).digest('hex').slice(0, 12)}]`;

export const EMBEDDED_ASK = 'A name such as [embedded-1a2b3c4d5e6f] in a file stands for the data of a picture or font kept inside it. Keep it exactly as it is, or copy it to use the same picture elsewhere.';

export const withoutEmbedded = (text: string): string => (text.includes(';base64,') ? text.replace(DATA, (_whole, start: string, data: string) => start + nameOf(data)) : text);

export function withEmbedded(text: string, files: Readonly<Record<string, string>>): string {
  if (!text.includes('[embedded-')) return text;
  const kept = new Map(Object.values(files).filter((body) => body.includes(';base64,')).flatMap((body) => Array.from(body.matchAll(DATA), (match) => [nameOf(match[2]!), match[2]!] as const)));
  return text.replace(NAME, (name) => kept.get(name) ?? name);
}
