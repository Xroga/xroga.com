// "Did you mean": the closest known names to one that was not found, so a slip costs one call and not a guess.
// The acceptance rule follows ClickHouse's NamePrompter (Apache-2.0), itself Clang's typo correction: at most one mistake
// per three characters, compared without case.
function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, previous[j]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = next;
  }
  return previous[b.length]!;
}

export function closestNames(name: string, known: Iterable<string>, limit = 2): string[] {
  const wanted = name.trim().toLowerCase();
  const allowed = Math.floor((wanted.length + 2) / 3);
  const bare = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return [...new Set(known)]
    .map(k => ({ k, d: bare(k) === bare(wanted) ? 0 : distance(wanted, k.toLowerCase()) }))
    .filter(x => x.d <= allowed)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map(x => x.k);
}

export const didYouMean = (name: string, known: Iterable<string>): string => {
  const close = closestNames(name, known);
  return close.length ? ` Did you mean ${close.map(c => `"${c}"`).join(' or ')}?` : '';
};
