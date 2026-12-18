/**
 * When files are longer than the answer can read, the part kept is the part that is about the question, not only the start of each file.
 * Plain word matching (BM25) on paragraphs: no model call, no delay. The start of the file is always kept for its title and framing.
 */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}_-]{1,}/gu;
const words = (text: string): string[] => text.toLowerCase().match(WORD) ?? [];

function pieces(text: string, size = 1_200): string[] {
  const out: string[] = [];
  for (const block of text.split(/\n{2,}/)) {
    if (block.length <= size * 1.5) { out.push(block); continue; }
    for (let at = 0; at < block.length; at += size) out.push(block.slice(at, at + size));
  }
  return out;
}

export function focusDocument(text: string, question: string, budget: number): string {
  if (text.length <= budget) return text;
  const asked = [...new Set(words(question))].filter(word => word.length > 2);
  const head = Math.floor(budget * 0.2);
  if (!asked.length || budget < 2_000) return text.slice(0, budget);
  const parts = pieces(text);
  const docs = parts.map(part => words(part));
  const average = docs.reduce((sum, list) => sum + list.length, 0) / Math.max(1, docs.length);
  const frequency = new Map<string, number>();
  for (const word of asked) frequency.set(word, docs.filter(list => list.includes(word)).length);
  const scored = parts.map((part, index) => {
    const list = docs[index]!;
    let score = 0;
    for (const word of asked) {
      const f = list.filter(item => item === word).length;
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - frequency.get(word)! + 0.5) / (frequency.get(word)! + 0.5));
      score += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * list.length / Math.max(1, average)));
    }
    return { index, score, size: part.length };
  });
  let used = 0, start = 0;
  const keep = new Set<number>();
  for (const [index, part] of parts.entries()) { if (used + part.length > head) break; keep.add(index); used += part.length + 2; start = index + 1; }
  for (const item of scored.filter(entry => entry.index >= start && entry.score > 0).sort((a, b) => b.score - a.score)) {
    if (used + item.size + 2 > budget - 200) continue;
    keep.add(item.index); used += item.size + 2;
  }
  // Nothing matched: the start of the file is the best guess, as before.
  if (keep.size <= start && scored.every(entry => entry.score === 0)) return text.slice(0, budget);
  const chosen = [...keep].sort((a, b) => a - b);
  const out: string[] = [];
  let previous = -1;
  for (const index of chosen) {
    if (previous >= 0 && index !== previous + 1) out.push('[… part of the file not shown …]');
    out.push(parts[index]!);
    previous = index;
  }
  if (previous < parts.length - 1) out.push('[… the rest of the file is not shown; the shown parts are those closest to the question …]');
  return out.join('\n\n').slice(0, budget);
}
