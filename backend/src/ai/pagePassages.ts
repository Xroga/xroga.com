/**
 * Reads a long page quickly: the whole page is split into short passages, and the ones that best answer the question
 * are chosen by BM25, a standard ranking of text against a query. A page of any length costs milliseconds, and the
 * writer receives its opening and its relevant parts in their own order.
 */
const CHUNK = 700;
/** Scripts written without spaces: two signs at a time stand for a word, as gpt-researcher's ranking does. */
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu;
/** Words as they are compared: without accents, and one form for one thing and several. */
export const tokens = (text: string): string[] => {
  const plain = text.toLowerCase().normalize('NFKC'), found: string[] = [];
  const spaced = plain.replace(JOINED, (run) => { const signs = [...run]; for (let at = 0; at < Math.max(1, signs.length - 1); at++) found.push(signs.slice(at, at + 2).join('')); return ' '; });
  for (const word of spaced.normalize('NFKD').replace(/\p{M}+/gu, '').match(/[\p{L}\p{N}]{2,}/gu) ?? []) {
    found.push(!/^[a-z]{5,}$/.test(word) || /(?:ss|us|is)$/.test(word) ? word : word.endsWith('ies') ? word.slice(0, -3) + 'y' : /(?:sses|xes|zes|ches|shes)$/.test(word) ? word.slice(0, -2) : word.endsWith('s') ? word.slice(0, -1) : word);
  }
  return found;
};

export function passages(text: string): string[] {
  const found: string[] = [];
  let held = '';
  for (const line of text.split('\n')) {
    // A very long line is cut at sentence ends.
    for (const part of line.length > CHUNK * 2 ? line.split(/(?<=[.!?۔。])\s*/u) : [line]) {
      if (held && held.length + part.length > CHUNK) { found.push(held); held = ''; }
      held = held ? held + '\n' + part : part;
      while (held.length > CHUNK * 2) { found.push(held.slice(0, CHUNK)); held = held.slice(CHUNK); }
    }
  }
  if (held) found.push(held);
  return found;
}

/**
 * The opening of the page and its best passages for the question, within the budget, in page order. With `places`, each
 * jump says where it lands, and a question that shares no word with the text is answered from all of it, not its start.
 */
export function relevantPassages(text: string, question: string, budget: number, places?: (parts: readonly string[]) => string[]): string {
  if (text.length <= budget) return text;
  const parts = passages(text), words = parts.map(tokens);
  const average = words.reduce((sum, list) => sum + list.length, 0) / (words.length || 1);
  const asked = [...new Set(tokens(question))];
  const counts = words.map(list => list.reduce((map, word) => map.set(word, (map.get(word) ?? 0) + 1), new Map<string, number>()));
  const rarity = new Map(asked.map(word => {
    const holding = counts.filter(count => count.has(word)).length;
    return [word, Math.log(1 + (parts.length - holding + 0.5) / (holding + 0.5))];
  }));
  const ranked = parts.map((_, index) => ({ index, score: asked.reduce((sum, word) => {
    const times = counts[index]!.get(word) ?? 0;
    return sum + rarity.get(word)! * (times * 2.5) / (times + 1.5 * (0.25 + 0.75 * words[index]!.length / (average || 1)));
  }, 0) })).sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = new Set<number>();
  let used = 0;
  // The opening says what the page is; with no matching words the page is read from its start.
  const found = ranked.filter(item => item.score > 0).map(item => item.index);
  const where = places?.(parts);
  const spread = Math.max(1, Math.ceil(text.length / Math.max(1, budget)));
  const even = where && !found.length ? [...parts.keys()].filter(index => index % spread === 0) : [];
  // The same words again, such as a line printed on every page, add nothing.
  const said = new Set<string>();
  for (const index of [0, ...found, ...even, ...parts.keys()]) {
    const cost = parts[index]!.length + 2 + (where ? where[index]!.length + 8 : 0);
    if (chosen.has(index) || used + (where ? cost : parts[index]!.length) > budget) continue;
    const words_ = where && words[index]!.join(' ');
    if (words_ && said.has(words_)) continue;
    if (words_) said.add(words_);
    chosen.add(index);
    used += cost;
  }
  const ordered = [...chosen].sort((a, b) => a - b);
  return ordered.map((index, at) => (at && index !== ordered[at - 1]! + 1 ? (where?.[index] ? `[… ${where[index]}]\n` : '[…]\n') : '') + parts[index]!).join('\n');
}
