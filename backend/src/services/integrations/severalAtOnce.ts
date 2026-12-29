/** Every item, a dozen at a time, in order: none is left out for being late in the list, and the provider is not flooded. */
export async function severalAtOnce<A, B>(items: readonly A[], work: (item: A) => Promise<B>, most = 12): Promise<B[]> {
  const out: B[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(most, items.length) }, async () => {
    while (next < items.length) { const at = next++; out[at] = await work(items[at]!); }
  }));
  return out;
}
