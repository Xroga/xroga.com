/**
 * Finding text by words, for code, repositories and directories alike: BM25 over weighted fields, so a word in a name
 * counts for more than one in the body. A name such as addToCart is also found by "cart", a word by its other forms,
 * and a word that is nowhere by the closest one that is. The method is codebase-context's (MIT), written here.
 */
export interface RankField { text: string; weight: number }
export interface RankHit { at: number; score: number; matched: string[] }

/** The form a word is compared in: endings that only change its grammar are dropped. */
export function stem(word: string): string {
  if (!/^[a-z]{5,}$/.test(word)) return word.length > 3 && /^[a-z]+[^s]s$/.test(word) ? word.slice(0, -1) : word;
  const cut = word.replace(/ies$/, 'y').replace(/(?:ations?|ating|ated)$/, 'ate').replace(/(?:ings?|ed|ers?)$/, '').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1').replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '');
  return cut.length >= 3 ? cut : word;
}

/** The words of a text: each name whole, and its parts when it is written in camel case or with underscores. */
export function wordsIn(text: string): string[] {
  const found: string[] = [];
  for (const [raw] of text.matchAll(/[\p{L}\p{N}_$]+/gu)) {
    const parts = raw.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[ _$]+/).filter(Boolean);
    if (parts.length > 1) found.push(raw.toLowerCase());
    for (const part of parts) found.push(stem(part.toLowerCase()));
  }
  return found;
}

const pieces = (word: string): Set<string> => new Set(Array.from({ length: word.length + 1 }, (_, at) => ` ${word} `.slice(at, at + 3)));
/** How alike two words are, by the three-letter pieces they share (1 is the same word). */
export function likeness(a: string, b: string): number {
  const left = pieces(a), right = pieces(b);
  let shared = 0;
  for (const piece of left) if (right.has(piece)) shared++;
  return (2 * shared) / (left.size + right.size);
}

/** The names most like one that was not found, closest first. */
export function closest(name: string, names: readonly string[], limit = 3, least = 0.45): string[] {
  const wanted = name.toLowerCase();
  return names.map((item) => ({ item, like: likeness(wanted, item.toLowerCase()) })).filter(({ like }) => like >= least)
    .sort((a, b) => b.like - a.like || a.item.length - b.item.length).slice(0, limit).map(({ item }) => item);
}

/** Reads the items once; each search over them is then quick. */
export function rankIndex(items: readonly (readonly RankField[])[]): (query: string) => RankHit[] {
  const weights: Array<Map<string, number>> = [];
  const strongest: Array<Map<string, number>> = [];
  const lengths: number[] = [];
  const holding = new Map<string, number>();
  for (const fields of items) {
    const counts = new Map<string, number>(), top = new Map<string, number>();
    let length = 0;
    for (const { text, weight } of fields) for (const word of wordsIn(text)) { counts.set(word, (counts.get(word) ?? 0) + weight); top.set(word, Math.max(top.get(word) ?? 0, weight)); length++; }
    for (const word of counts.keys()) holding.set(word, (holding.get(word) ?? 0) + 1);
    weights.push(counts);
    strongest.push(top);
    lengths.push(length);
  }
  const average = Math.max(1, lengths.reduce((sum, length) => sum + length, 0) / Math.max(1, items.length));
  return (query) => {
    const asked = [...new Set(wordsIn(query))].filter((word) => word.length > 1 || /[^\x00-\x7f]/.test(word));
    const terms = asked.flatMap((word) => {
      if (holding.has(word)) return [{ word, as: word, share: 1 }];
      // Not there as a word: names that hold it (and languages written without spaces), then the closest spelling.
      const inside = word.length > 2 || /[^\x00-\x7f]/.test(word) ? [...holding.keys()].filter((known) => known.includes(word)).slice(0, 40) : [];
      if (inside.length) return inside.map((as) => ({ word, as, share: 0.7 }));
      return word.length > 3 ? closest(word, [...holding.keys()], 3, 0.6).map((as) => ({ word, as, share: 0.5 })) : [];
    });
    return weights.map((counts, at) => {
      const best = new Map<string, number>();
      for (const { word, as, share } of terms) {
        const count = counts.get(as);
        if (!count) continue;
        const rarity = Math.log(1 + (items.length - holding.get(as)! + 0.5) / (holding.get(as)! + 0.5));
        // Repeats stop counting after a few, so where the word stands is weighed on its own as well.
        const place = 1 + (strongest[at]!.get(as)! - 1) / 4;
        const score = share * rarity * place * (count * 2.2) / (count + 1.2 * (0.25 + 0.75 * lengths[at]! / average));
        best.set(word, Math.max(best.get(word) ?? 0, score));
      }
      // An item that answers more of what was asked goes above one that repeats a single word of it.
      const score = [...best.values()].reduce((sum, value) => sum + value, 0) * (0.5 + 0.5 * best.size / Math.max(1, asked.length));
      return { at, score, matched: [...best.keys()] };
    }).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score || a.at - b.at);
  };
}
