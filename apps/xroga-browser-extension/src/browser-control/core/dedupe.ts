// Sections that repeat word for word inside one page's text (a "related posts" block shown twice, a newsletter box on every card) are read once. The same exact-repeat idea as searxNcrawl's dedup
// mode and trafilatura's deduplication; short lines (list items, headings, "Read more") are never dropped, because they repeat for good reason.

const MIN_CHARS = 60;

export function dropRepeatedBlocks(text: string): { text: string; removed: number } {
  const seen = new Set<string>();
  let removed = 0;
  const kept = text.split(/\n{2,}/).filter(block => {
    const key = block.replace(/\s+/g, ' ').trim().toLowerCase();
    if (key.length < MIN_CHARS) return true;
    if (seen.has(key)) { removed++; return false; }
    seen.add(key);
    return true;
  });
  return { text: kept.join('\n\n'), removed };
}
