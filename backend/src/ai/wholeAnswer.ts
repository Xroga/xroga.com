/**
 * Whether a text is an answer for a person. The computer agent used to take every reply that was no action for its answer, and only the kinds
 * of damage seen before were kept out: each new kind reached the person as raw code (five on 2026-12-24 and 25). It is the other way round
 * now: a reply is an answer only when, outside its code boxes, nothing is left that only a program reads.
 * The website draws every answer through `readableAnswer`, so one that was saved damaged is not shown raw either.
 */

const BOXED = /```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]+`|\$\$[\s\S]*?\$\$|\{=[^}\n]*\}|\]\([^)\n]*\)|\b[A-Za-z]:\\[^\s"'<>|{}]*/g;
/** Pieces of JSON: a name with its colon, a closed text before a closing bracket, a line break or a quote written as an escape. */
const PIECES = [/[{,]\s*"[^"\n]{1,60}"\s*:/, /^\s*"?[^\s"]{0,60}"\s*:\s*["{[\d]/m, /"[^"\s]{1,30}"\s*:\s*["{[\d]/, /["\]}]\s*\}\s*[\]}]*\s*$/m, /\\[nrt](?=[\s\\"'`<>{}()[\]/;,]|$)/, /\\"/, /<\/?(?:tool|args|invoke|parameter|result)\b/];
const TAG = /^\s*<(?:!doctype|\/?(?:html|head|body|script|style|div|span|canvas|button|meta|link|title|main|section))\b[^>]*>/i;
/** A line of a program: it ends like one and holds what prose does not, it is a tag of a page, or it declares something. */
const codeLine = (line: string): boolean => TAG.test(line) || !/^\s*(?:[-*+>|#]|\d+[.)])\s/.test(line) && (
  /^\s*[}\])]+[;,)]*\s*$/.test(line) || (/[;{]\s*$/.test(line) && /[=()<>{}[\]]/.test(line))
  || /^\s*(?:const|let|var|import|export|function|def|class|return|async|await)\b.*[=({:;]/.test(line) && !/[.!?]\s*$/.test(line));

/** The text without what is meant to be code: boxes, inline code, formulas, links, paths and Xroga's own marks. Every other character keeps its place. */
export const proseOf = (text: string): string => text.replace(BOXED, box => box.replace(/[^\n]/g, ' '));

export function isWholeAnswer(text: string): boolean {
  const prose = proseOf(text);
  return !PIECES.some(piece => piece.test(prose)) && prose.split('\n').filter(codeLine).length < 2;
}

export const DAMAGED = 'This reply was damaged on its way here, so its last step was not carried out. Say "continue" and Xroga will finish it.';
/** The names in the details of an action. Two of them in one piece of data mean an action, not something the person asked to see. */
const DETAILS = /"(?:tool|args|path|command|cwd|old|new|append|edits|say|next|also|after|done|status|waitMs)"\s*:/g;

/** Where a bracket that opens at `from` closes, or -1. */
function closes(text: string, from: number): number {
  let depth = 0, quoted = false;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) { if (char === '\\') i += 1; else if (char === '"') quoted = false; } else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') depth += 1;
    else if ((char === '}' || char === ']') && (depth -= 1) === 0) return i + 1;
  }
  return -1;
}

/** The sentences before the first remains of an action, and what happened to the rest. */
function withoutRemains(text: string, prose: string, until: number): string {
  const first = Math.min(until, ...PIECES.map(piece => { const found = prose.search(piece); return found < 0 ? until : found; }));
  const ends = [...prose.slice(0, first).matchAll(/[.!?:।。！？؟](?=["”)\]]*(?:\s|$))|\n\s*\n/g)].at(-1);
  const before = ends ? text.slice(0, ends.index + 1).trim() : '';
  return `${before}${before ? '\n\n' : ''}${DAMAGED}`;
}

/** The answer as a person may see it: loose data and code in code boxes, and the remains of a lost action never at all. */
export function readableAnswer(text: string): string {
  if (isWholeAnswer(text)) return text;
  const prose = proseOf(text);
  const at = prose.search(/\{\s*"[^"\n]{1,60}"\s*:/);
  // The end of an action whose beginning is lost: it closes brackets that nothing in the answer opens.
  const tail = /["\]}]\s*\}\s*[\]}]*\s*$/.test(prose) && (prose.match(/[}\]]/g)?.length ?? 0) > (prose.match(/[{[]/g)?.length ?? 0);
  if (at >= 0) {
    const end = closes(text, at), piece = text.slice(at, end < 0 ? undefined : end), rest = end < 0 ? '' : text.slice(end);
    if ((piece.match(DETAILS)?.length ?? 0) >= 2 && (end < 0 || /^[\s\]}]*$/.test(rest))) return withoutRemains(text, prose, at);
    if (end > 0 && !/^[\s]*[\]}]/.test(rest)) {
      const boxed = piece.includes('\n') || piece.length > 160 ? `\n\n\`\`\`json\n${piece}\n\`\`\`\n\n` : `\`${piece}\``;
      return text.slice(0, at) + boxed + readableAnswer(rest);
    }
  }
  if (tail) return withoutRemains(text, prose, prose.length);
  // Lines of a program written as if they were words: from the first to the last of them they go into one box.
  const lines = text.split('\n'), program = prose.split('\n').map(codeLine), out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!program[i]) { out.push(lines[i]!); continue; }
    let last = i;
    for (let k = i + 1; k < lines.length && k <= last + 3; k += 1) if (program[k]) last = k;
    if (last === i || lines.slice(i, last + 1).every(line => /^(?: {4}|\t|\s*$)/.test(line))) { out.push(...lines.slice(i, last + 1)); i = last; continue; }
    out.push('```', ...lines.slice(i, last + 1), '```');
    i = last;
  }
  return out.join('\n');
}
