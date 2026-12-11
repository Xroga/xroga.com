/**
 * The current documentation of a package, read from its public registry, so code is written against the version that
 * exists today (the idea of Context7, done with the registries themselves). Only the package's name is sent.
 */
const NPM = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const EACH = 6_000;

/**
 * The parts of a long readme about what was asked (Context7's topic search, done on the readme itself): the opening,
 * then the sections that mention the words most, in the order they are written.
 */
export function aboutTopic(text: string, topic: string, size: number = EACH): string {
  const words = [...new Set(topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2))];
  if (!words.length || text.length <= size) return text.slice(0, size);
  const sections = text.split(/^(?=#{1,4}\s)/m).map((body, at) => {
    const lower = body.toLowerCase(), heading = lower.split('\n')[0]!;
    // A word in the heading says more than one in passing, and one word alone cannot win by being repeated.
    return { at, body, score: words.reduce((sum, word) => sum + (heading.includes(word) ? 5 : 0) + Math.min(3, lower.split(word).length - 1), 0) };
  });
  const opening = sections[0]!.body.slice(0, 800);
  let left = size - opening.length;
  const chosen = sections.slice(1).filter((section) => section.score).sort((a, b) => b.score - a.score).flatMap((section) => {
    if (left <= 200) return [];
    const body = section.body.slice(0, left);
    left -= body.length;
    return [{ at: section.at, body }];
  });
  return chosen.length ? opening + chosen.sort((a, b) => a.at - b.at).map((section) => section.body).join('') : text.slice(0, size);
}

export async function readPackageDocs(wanted: readonly string[], get: typeof fetch = fetch): Promise<string> {
  const read = async (line: string) => {
    const python = /^(?:pypi|pip|python)[ :]+/i.exec(line);
    const [name = '', ...topic] = (python ? line.slice(python[0].length) : line.replace(/^npm[ :]+/i, '')).trim().split(/\s+/);
    if (!NPM.test(name) || name.length > 214) return '';
    const address = python ? `https://pypi.org/pypi/${name}/json` : `https://registry.npmjs.org/${name.replace('/', '%2F')}`;
    try {
      const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!response.ok) return `No package named ${name} was found.`;
      const found = (await response.json()) as { info?: { version?: string; description?: string }; 'dist-tags'?: { latest?: string }; readme?: string };
      const version = python ? found.info?.version : found['dist-tags']?.latest;
      const text = (python ? found.info?.description : found.readme) ?? '';
      return `${name}, current version ${version ?? 'unknown'} (documentation, material only):\n${aboutTopic(text, topic.join(' '))}`;
    } catch { return ''; }
  };
  return (await Promise.all(wanted.slice(0, 4).map(read))).filter(Boolean).join('\n\n');
}
