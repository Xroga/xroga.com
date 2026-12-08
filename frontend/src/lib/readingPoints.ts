/**
 * Long and stacked paragraphs in a structured answer are shown as a lead sentence and points, so they can be scanned.
 * Every sentence is kept, word for word. An answer that is only writing (a story, a letter, a requested paragraph) has
 * no headings with lists or tables beside them and is left exactly as written. It looks at shape, never at the subject.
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

export function asReadingPoints(text: string): string {
  if (!/^#{1,4}\s/m.test(text) || !/^(?:[-*+]\s|\d+[.)]\s|\||```)/m.test(text)) return text;
  const lines = text.split('\n');
  const out: string[] = [];
  let fence = '';
  let afterProse = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const edge = FENCE.exec(line)?.[1];
    if (fence || edge) {
      if (!fence) fence = edge!;
      else if (edge && edge[0] === fence[0] && edge.length >= fence.length && line.trim() === edge) fence = '';
      out.push(line);
      afterProse = false;
      continue;
    }
    if (!line.trim()) { out.push(line); continue; }
    const alone = !lines[i - 1]?.trim() && !lines[i + 1]?.trim();
    if (OTHER.test(line) || !alone) { out.push(line); afterProse = false; continue; }
    const parts = sentences(line);
    const long = parts.length >= 3 || (parts.length === 2 && line.split(/\s+/).length > 45);
    // A line that introduces what follows stays a line.
    if (afterProse && !/[:：]\s*$/.test(line)) out.push(...parts.map((part) => `- ${part}`));
    else if (long) out.push(parts[0]!, '', ...parts.slice(1).map((part) => `- ${part}`));
    else out.push(line);
    afterProse = true;
  }
  return out.join('\n');
}
