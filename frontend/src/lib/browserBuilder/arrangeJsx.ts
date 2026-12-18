/** The same sections editor for React: reads the elements a component returns, straight from its source. */
import type { PageBlock } from './arrange';

interface Node extends PageBlock { tag: string; children: Node[] }

/** The index after a string, template or comment that starts at `at`, or `at` when none does. */
function skipQuoted(code: string, at: number): number {
  const c = code[at]!;
  if (c === '/' && code[at + 1] === '/') { const end = code.indexOf('\n', at); return end < 0 ? code.length : end; }
  if (c === '/' && code[at + 1] === '*') { const end = code.indexOf('*/', at + 2); return end < 0 ? code.length : end + 2; }
  if (c !== '"' && c !== "'" && c !== '`') return at;
  for (let i = at + 1; i < code.length; i++) {
    if (code[i] === '\\') i++;
    else if (code[i] === c) return i + 1;
  }
  return code.length;
}

const OPENS = /^<(?:([A-Za-z][\w.:-]*)(?=[\s/>{])|(?=>))/;

/** The index after the `}` that closes the brace at `at`. Elements inside are read so their text cannot unbalance it. */
function skipBraces(code: string, at: number): number {
  let depth = 0;
  for (let i = at; i < code.length;) {
    const after = skipQuoted(code, i);
    if (after !== i) { i = after; continue; }
    const c = code[i]!;
    if (c === '<' && /(?:[({[,?:&|=>]|return)\s*$/.test(code.slice(Math.max(at, i - 12), i))) {
      const inner = element(code, i);
      if (inner) { i = inner.end; continue; }
    }
    if (c === '{') depth++;
    else if (c === '}' && !--depth) return i + 1;
    i++;
  }
  return code.length;
}

function element(code: string, start: number): Node | null {
  const opening = OPENS.exec(code.slice(start, start + 80));
  if (!opening) return null;
  const tag = opening[1] ?? '';
  let i = start + opening[0].length;
  for (;;) {
    if (i >= code.length) return null;
    if (code[i] === '{') { i = skipBraces(code, i); continue; }
    const after = skipQuoted(code, i);
    if (after !== i) { i = after; continue; }
    if (code[i] === '/' && code[i + 1] === '>') return { start, end: i + 2, tag, label: tag, children: [] };
    if (code[i] === '>') { i++; break; }
    i++;
  }
  const children: Node[] = [];
  let words = '';
  while (i < code.length) {
    if (code[i] === '{') {
      const end = skipBraces(code, i), inside = code.slice(i + 1, end - 1).trim();
      const used = /<([A-Za-z][\w.]*)/.exec(inside)?.[1];
      if (used) children.push({ start: i, end, tag: '{}', label: used, children: [] });
      i = end;
    } else if (code.startsWith('</', i)) {
      const end = code.indexOf('>', i) + 1;
      if (!end) return null;
      const heading = /<h[1-6]\b[^>]*>([^<{]+)/.exec(code.slice(start, end))?.[1];
      const label = (heading ?? words).replace(/\s+/g, ' ').trim().slice(0, 40) || tag || 'group';
      return { start, end, tag, label, children };
    } else if (code[i] === '<') {
      const child = element(code, i);
      if (!child) return null;
      children.push(child);
      i = child.end;
    } else words += code[i++];
  }
  return null;
}

/** The sections of the longest page a component in this file returns. */
export function jsxBlocks(code: string): PageBlock[] {
  let best: Node[] = [];
  for (const found of code.matchAll(/(?:\breturn|=>)\s*\(?\s*(?=<)/g)) {
    let node = element(code, found.index + found[0].length);
    while (node) {
      const only: Node | undefined = node.children.find((child) => child.tag === 'main') ?? (node.children.length === 1 ? node.children[0] : undefined);
      if (!only || only.children.length < 2) break;
      node = only;
    }
    if (node && node.children.length > best.length) best = node.children;
  }
  return best.length > 1 ? best.map(({ start, end, label }) => ({ start, end, label })) : [];
}

/** A ready-made HTML block written as JSX. */
export const asJsx = (html: string): string => html
  .replace(/style="([^"]*)"/g, (_, css: string) => `style={{ ${css.split(';').filter(Boolean).map((rule) => {
    const [name, ...value] = rule.split(':');
    return `${name!.trim().replace(/-(\w)/g, (__, letter: string) => letter.toUpperCase())}: '${value.join(':').trim()}'`;
  }).join(', ')} }}`)
  .replace(/<(input)\b([^>]*?)\s*\/?>/g, '<$1$2 />')
  .replace(/rows="(\d+)"/g, 'rows={$1}')
  .replace(/enctype=/g, 'encType=');
