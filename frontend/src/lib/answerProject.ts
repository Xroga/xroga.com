/** Files written out in an answer: which block is which file, and the page that runs them together. */
import { programDocument, projectKind } from './browserBuilder/programs';

const PATH = /(?:^|[\s*`#(\[])((?:[\w@.-]+\/)*[\w@-][\w@.-]*\.(?:jsx?|tsx?|mjs|cjs|html?|css|scss|py|json|sql|md|ya?ml|toml|vue|svelte|java|go|rs|php|rb|sh))(?=$|[\s*`:,)\]—–])/i;

/** The file a block is, from its fence line or the short line that introduces it. */
export function fileName(info: string, before = ''): string | undefined {
  const named = /(?:path|file|filename|title)=["']?([^\s"']+)/i.exec(info)?.[1];
  if (named) return named.replace(/^\.?\//, '');
  const line = before.trim().split('\n').pop()!.trim();
  // A sentence that merely mentions a file is not its title.
  if (!line || line.length > 140 || !/^(?:\d+[.)]\s*)?[*`#\s]*[\w@./-]+\.\w+/.test(line)) return;
  return PATH.exec(line)?.[1]?.replace(/^\.?\//, '');
}

export type AnswerFiles = Record<string, string>;

const data = (value: string) => value.replace(/<\/(script|style)/gi, '<\\/$1');

/** The page to run for these files, or nothing when they cannot be run in a browser. */
export function projectPage(files: AnswerFiles, nonce: string): string | undefined {
  if (Object.keys(files).length < 2) return;
  const kind = projectKind(files);
  if (kind === 'react' || kind === 'python') return programDocument(files, nonce);
  // A plain site: its own style and script files are placed into the page.
  const html = files['index.html'];
  if (!html) return;
  const local = (address: string) => files[address.replace(/^\.?\//, '')];
  return html
    .replace(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi, (tag, address: string) => local(address) === undefined ? tag : `<style>${data(local(address)!)}</style>`)
    .replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (tag, a: string, address: string, b: string) => local(address) === undefined ? tag : `<script${(a + b).trimEnd()}>${data(local(address)!)}</script>`);
}
