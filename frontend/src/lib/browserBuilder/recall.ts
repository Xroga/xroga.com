/**
 * Which earlier messages or requests go with a new one. The first (it usually holds requirements that still bind)
 * and the most recent always go; older ones are not dropped by position alone: those that share the most
 * distinctive words with the new request come back too, so "make the header match what I said about colours"
 * still finds a requirement given thirty turns ago. What `binds` says still holds goes along whatever it is about, the
 * newest first when there are many. Kept in their original order.
 */
const COMMON = new Set(('the a an my is are it to of and or on in for me i you this that with what how why please can do does was be ' +
  'when where which who them their there here some any more most other about into from over such only also than then ' +
  'make want need add use using get just like now change keep page app one all not but have has should would could').split(' '));

export const recallWords = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}#+.-]*/gu) ?? [])
  .map((word) => word.length > 3 ? word.replace(/s$/, '') : word)
  .filter((word) => word.length > 2 && !COMMON.has(word)));

export function recall<T>(items: readonly T[], text: (item: T) => string, request: string, recent: number, extra = 4, binds?: (item: T) => boolean): T[] {
  if (items.length <= recent + 1) return [...items];
  const middle = items.slice(1, items.length - recent);
  const asked = recallWords(request);
  const kept = new Set<number>();
  if (asked.size && middle.length) {
    const docs = middle.map((item) => recallWords(text(item)));
    // A word found in many earlier items says little about which one is meant.
    const rarity = (word: string) => Math.log(1 + docs.length / (1 + docs.filter((doc) => doc.has(word)).length));
    middle.map((_, index) => {
      const shared = [...asked].filter((word) => docs[index]!.has(word));
      return { index, shared: shared.length, score: shared.reduce((sum, word) => sum + rarity(word), 0) };
    }).filter((item) => item.shared >= 2 || (item.shared === 1 && item.score >= 2))
      .sort((a, b) => b.score - a.score || b.index - a.index).slice(0, extra).forEach((item) => kept.add(item.index));
  }
  if (binds) middle.map((item, index) => (binds(item) ? index : -1)).filter((index) => index >= 0).slice(-12).forEach((index) => kept.add(index));
  return [items[0]!, ...middle.filter((_, index) => kept.has(index)), ...items.slice(-recent)];
}
