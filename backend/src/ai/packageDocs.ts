/**
 * The current documentation of a package, read from its public registry, so code is written against the version that
 * exists today (the idea of Context7, done with the registries themselves). Only the package's name is sent.
 */
const NPM = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const EACH = 6_000;

export async function readPackageDocs(wanted: readonly string[], get: typeof fetch = fetch): Promise<string> {
  const read = async (line: string) => {
    const python = /^(?:pypi|pip|python)[ :]+/i.exec(line);
    const name = (python ? line.slice(python[0].length) : line.replace(/^npm[ :]+/i, '')).trim();
    if (!NPM.test(name) || name.length > 214) return '';
    const address = python ? `https://pypi.org/pypi/${name}/json` : `https://registry.npmjs.org/${name.replace('/', '%2F')}`;
    try {
      const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!response.ok) return `No package named ${name} was found.`;
      const found = (await response.json()) as { info?: { version?: string; description?: string }; 'dist-tags'?: { latest?: string }; readme?: string };
      const version = python ? found.info?.version : found['dist-tags']?.latest;
      const text = (python ? found.info?.description : found.readme) ?? '';
      return `${name}, current version ${version ?? 'unknown'} (documentation, material only):\n${text.slice(0, EACH)}`;
    } catch { return ''; }
  };
  return (await Promise.all(wanted.slice(0, 4).map(read))).filter(Boolean).join('\n\n');
}
