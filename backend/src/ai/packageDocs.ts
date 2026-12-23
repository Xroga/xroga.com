/**
 * The current documentation of a package, read from its public registry and from the files the package itself ships, so
 * code is written against the version that exists today (the idea of Context7, done with the registries themselves).
 * Only the package's name is sent. The npm registry now leaves the readme out for most packages, so the readme, the
 * documentation folder and the type declarations are read from the published files (jsDelivr's copy of npm).
 */
import { rankIndex } from './textRank.js';

const NPM = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const EACH = 6_000;
/** One file bigger than this is not opened: it is a bundle, not something to read. */
const LARGEST = 1_500_000;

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

/** The declarations of a type file that are about the topic: each exported thing with the comment above it. */
export function declarationsAbout(text: string, topic: string, size: number): string {
  const blocks = text.split(/\n(?=\s*(?:\/\*\*|export |declare |interface |type |class |function |namespace ))/).filter((block) => block.trim());
  const best = rankIndex(blocks.map((block) => [{ text: /(?:function|class|interface|type|const|namespace)\s+([\w$]+)/.exec(block)?.[1] ?? '', weight: 4 }, { text: block, weight: 1 }]))(topic);
  let left = size;
  const kept = best.flatMap(({ at }) => { const block = blocks[at]!.slice(0, 1_500); if (block.length > left) return []; left -= block.length; return [{ at, block }]; });
  return kept.sort((a, b) => a.at - b.at).map(({ block }) => block).join('\n');
}

interface Listed { name: string; size: number }

async function text(get: typeof fetch, address: string): Promise<string> {
  try {
    const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
    return response.ok && Number(response.headers.get('content-length') ?? 0) <= LARGEST ? await response.text() : '';
  } catch { return ''; }
}

/** What the published package says about itself: its readme, then the pages of its docs and the types about the topic. */
async function shipped(get: typeof fetch, name: string, version: string, topic: string): Promise<string> {
  let files: Listed[] = [];
  try { files = ((JSON.parse(await text(get, `https://data.jsdelivr.com/v1/packages/npm/${name}@${version}?structure=flat`)) as { files?: Listed[] }).files ?? []).filter((file) => typeof file?.name === 'string' && file.size <= LARGEST); } catch { /* no list: nothing more to read */ }
  const read = (path: string) => text(get, `https://cdn.jsdelivr.net/npm/${name}@${version}${path.split('/').map(encodeURIComponent).join('/')}`);
  const readme = files.find((file) => /^\/readme(\.md|\.markdown|\.txt)?$/i.test(file.name));
  const pages = files.filter((file) => /\.mdx?$/i.test(file.name) && file !== readme && !/(^|\/)(changelog|license|licence|contributing|code_of_conduct|security|node_modules)/i.test(file.name));
  const types = files.filter((file) => /\.d\.[mc]?ts$/i.test(file.name) && !/\/node_modules\//.test(file.name));
  const about = (list: Listed[], most: number) => (topic ? rankIndex(list.map((file) => [{ text: file.name.replace(/\.d\.[mc]?ts$|\.mdx?$/i, ''), weight: 1 }]))(topic).slice(0, most).map(({ at }) => list[at]!) : []);
  const entry = topic ? types.filter((file) => /^\/(?:(?:dist|types|lib|build)\/)*(?:index|main)\.d\.[mc]?ts$/i.test(file.name)).sort((a, b) => a.name.length - b.name.length).slice(0, 1) : [];
  const named = about(types, 2);
  // No type file carries the name: a source file may (three's GLTFLoader.js), and otherwise what the small type files hold is searched.
  const sources = named.length ? [] : about(files.filter((file) => /\.m?js$/i.test(file.name) && !/\.min\.|(^|\/)(node_modules|test|tests|umd|cjs)\//i.test(file.name)), 1);
  const small = topic && !named.length && !sources.length ? types.filter((file) => file.size < 60_000 && !entry.includes(file)).sort((a, b) => b.size - a.size).slice(0, 30) : [];
  const chosenPages = about(pages, 3), chosenTypes = [...new Set([...named, ...sources, ...entry, ...small])];
  const [opening, pageTexts, typeTexts] = await Promise.all([
    readme ? read(readme.name) : '',
    Promise.all(chosenPages.map((file) => read(file.name))),
    Promise.all(chosenTypes.map((file) => read(file.name))),
  ]);
  // Files that hold the very name asked for come before those that only share a word with it.
  const words = topic.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  const holds = (body: string) => words.filter((word) => body.toLowerCase().includes(word)).length;
  const typed = typeTexts.map((body, at) => ({ body, name: chosenTypes[at]!.name })).sort((a, b) => holds(b.body) - holds(a.body));
  let typeRoom = 9_000;
  return [
    opening && aboutTopic(opening, topic),
    ...pageTexts.map((body, at) => body && `Its page ${chosenPages[at]!.name}:\n${aboutTopic(body, topic, 5_000)}`),
    ...typed.map(({ body, name: file }) => { const found = body && declarationsAbout(body, topic, Math.min(3_500, typeRoom)); typeRoom -= found.length; return found && `Its file ${file}:\n${found}`; }),
  ].filter(Boolean).join('\n\n');
}

export async function readPackageDocs(wanted: readonly string[], get: typeof fetch = fetch): Promise<string> {
  const read = async (line: string) => {
    const python = /^(?:pypi|pip|python)[ :]+/i.exec(line);
    const [asked = '', ...topic] = (python ? line.slice(python[0].length) : line.replace(/^npm[ :]+/i, '')).trim().split(/\s+/);
    // "react@18" or "flask==3.0" asks for the version the project uses.
    const [, name = asked, pinned] = (python ? /^([^=@]+)(?:==|@)([\w.+-]+)$/ : /^(@?[^@]+)@[~^]?([\w.+-]+)$/).exec(asked) ?? [];
    if (!NPM.test(name) || name.length > 214) return '';
    const address = python ? `https://pypi.org/pypi/${name}/${pinned ? `${pinned}/` : ''}json` : `https://registry.npmjs.org/${name.replace('/', '%2F')}`;
    try {
      const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!response.ok) return `No package named ${name}${python && pinned ? ` ${pinned}` : ''} was found.`;
      const found = (await response.json()) as { info?: { version?: string; description?: string }; 'dist-tags'?: Record<string, string>; versions?: Record<string, unknown>; readme?: string };
      const current = python ? found.info?.version : found['dist-tags']?.latest;
      // A pinned "18" or "next" is the newest release it names.
      const named = pinned && !python ? (found.versions?.[pinned] ? pinned : found['dist-tags']?.[pinned] ?? Object.keys(found.versions ?? {}).filter((version) => version.startsWith(`${pinned}.`) && !version.includes('-')).at(-1)) : undefined;
      const version = named ?? current;
      const held = (python ? found.info?.description : named && named !== current ? '' : found.readme) ?? '';
      const about = topic.join(' ');
      // A readme that never mentions the topic does not answer it, so the package's own files are read as well.
      const answers = Boolean(held.trim()) && (!about || topic.some((word) => word.length > 2 && held.toLowerCase().includes(word.toLowerCase())));
      const more = answers || python || !version ? '' : await shipped(get, name, version, about);
      const body = more || (held.trim() ? aboutTopic(held, about) : '');
      const label = `${name}, ${named && named !== current ? `version ${named} (the current one is ${current ?? 'unknown'})` : `current version ${version ?? 'unknown'}`}`;
      // Saying that nothing was found lets the model look elsewhere; an empty heading read as if it had been answered.
      return body ? `${label} (documentation, material only):\n${body}` : `${label}. The package ships no documentation, so look it up with "web: ${name} ${topic.join(' ') || 'documentation'}".`;
    } catch { return ''; }
  };
  return (await Promise.all(wanted.slice(0, 4).map(read))).filter(Boolean).join('\n\n');
}
