/**
 * Long paragraphs in a structured answer are set as short lines with space between them, so they can be read at a
 * glance. Every sentence is kept, word for word, and nothing is turned into a list. An answer that is only writing (a
 * story, a letter, a requested paragraph) has no headings with lists, tables or drawings and is left as written.
 */
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
/** Anything that is not a plain line of writing: headings, lists, tables, quotes, pictures, notes, maths and indents. */
const OTHER = /^(?:\s|#|[-*+]\s|\d+[.)]\s|\||>|!|\[|<|\$\$|["“«]|---|___|\*\*\*)/;
const ABBREVIATION = /(?:\b(?:e\.g|i\.e|vs|etc|approx|Mr|Mrs|Ms|Dr|Prof|St|No|Fig)|\b\p{Lu})\.\s*$/u;

const open = (text: string) => (text.split('**').length - 1) % 2 === 1 || (text.split('**').join('').split('*').length - 1) % 2 === 1 || (text.split('`').length - 1) % 2 === 1
  || (text.match(/[([]/g)?.length ?? 0) > (text.match(/[)\]]/g)?.length ?? 0);

function sentences(line: string): string[] {
  const out: string[] = [];
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(line)) {
    let part = segment;
    // A source number written after the full stop stays with the sentence it supports.
    const cited = out.length ? /^(?:\[\d+\]\s*)+/.exec(part)?.[0] : undefined;
    if (cited) { out[out.length - 1] += cited; part = part.slice(cited.length); }
    if (!part) continue;
    const last = out[out.length - 1];
    if (last !== undefined && (open(last) || ABBREVIATION.test(last))) out[out.length - 1] = last + part;
    else out.push(part);
  }
  return out.map((item) => item.trim()).filter(Boolean);
}

export function asReadingLines(text: string): string {
  if (!/^#{1,4}\s/m.test(text) || !/^(?:[-*+]\s|\d+[.)]\s|\||```)/m.test(text)) return text;
  const lines = text.split('\n');
  const out: string[] = [];
  let fence = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const edge = FENCE.exec(line)?.[1];
    if (fence || edge) {
      if (!fence) fence = edge!;
      else if (edge && edge[0] === fence[0] && edge.length >= fence.length && line.trim() === edge) fence = '';
      out.push(line);
      continue;
    }
    if (!line.trim()) { out.push(line); continue; }
    const alone = !lines[i - 1]?.trim() && !lines[i + 1]?.trim();
    const parts = OTHER.test(line) || !alone ? [] : sentences(line);
    if (parts.length < 2 || (parts.length === 2 && line.split(/\s+/).length <= 30)) { out.push(line); continue; }
    // Two short sentences share a line; a longer one has its own.
    const set: string[] = [];
    for (const part of parts) {
      const last = set[set.length - 1];
      if (last !== undefined && `${last} ${part}`.split(/\s+/).length <= 24) set[set.length - 1] = `${last} ${part}`;
      else set.push(part);
    }
    out.push(set.join(String.fromCharCode(10, 10)));
  }
  return out.join('\n');
}
