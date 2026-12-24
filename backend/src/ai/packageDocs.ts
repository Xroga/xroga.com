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

async function text(get: typeof fetch, address: string, largest = LARGEST): Promise<string> {
  try {
    const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
    return response.ok && Number(response.headers.get('content-length') ?? 0) <= largest ? await response.text() : '';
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

const parts = (version: string) => version.split('.').map((part) => Number.parseInt(part, 10) || 0);
/** Which of two release numbers is the later one: above zero when the first is. */
export function laterRelease(a: string, b: string): number {
  const [one, two] = [parts(a), parts(b)];
  for (let at = 0; at < 3; at++) if ((one[at] ?? 0) !== (two[at] ?? 0)) return (one[at] ?? 0) - (two[at] ?? 0);
  return 0;
}

/**
 * What a change log says between two releases: whole entries of new major versions, and of the others only the lines that
 * can break code (Context7's upgrade guide, done with the package's own change log).
 */
export function changesBetween(log: string, from: string, to: string, size = 16_000): string {
  // "16" as the end means everything called 16.
  const end = parts(to).length < 3 || !/^\d+\.\d+\.\d+/.test(to) ? `${to.split('.').concat(['99999', '99999']).slice(0, 3).join('.')}` : to;
  const entries = log.split(/^(?=#{1,3}\s+[^\n]*\d+\.\d+)/m).flatMap((body) => {
    const version = /^#{1,3}\s+[^\n]*?(\d+\.\d+(?:\.\d+)?)(-[\w.]+)?/.exec(body);
    return version && !version[2] && laterRelease(version[1]!, from) > 0 && laterRelease(version[1]!, end) <= 0 ? [{ version: version[1]!, body: body.trim() }] : [];
  });
  const BREAKS = /break|remov|drop|renam|deprecat|no longer|require|migrat|replac|minimum|must now|by default/i;
  const told = entries.map(({ version, body }) => ({ major: /^\d+\.0(?:\.0)?$/.test(version), body, lines: body.split('\n') }))
    .map(({ major, body, lines }) => ({ major, text: major ? body : lines.slice(1).some((line) => BREAKS.test(line)) ? [lines[0], ...lines.slice(1).filter((line) => BREAKS.test(line))].join('\n') : '' })).filter(({ text: body }) => body);
  let left = size;
  // The major releases are where code breaks, so they are given room first; the order stays that of the log.
  const chosen = new Map<number, string>();
  for (const [at, one] of [...told.entries()].sort((a, b) => Number(b[1].major) - Number(a[1].major))) {
    if (left < 200) break;
    const body = one.text.slice(0, Math.min(left, one.major ? 9_000 : 1_500));
    left -= body.length; chosen.set(at, body);
  }
  return [...chosen].sort((a, b) => a[0] - b[0]).map(([, body]) => body).join('\n\n');
}

/** The names a type file gives out. */
export function exportedNames(types: string): Set<string> {
  const names = new Set(Array.from(types.matchAll(/^\s*export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|var|enum|namespace)\s+([\w$]+)/gm), (match) => match[1]!));
  for (const group of types.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) for (const name of group[1]!.split(',')) { const last = name.trim().split(/\s+as\s+/).at(-1)?.replace(/^type\s+/, ''); if (last && /^[\w$]+$/.test(last)) names.add(last); }
  return names;
}

/** What has to change to move from one release of an npm package to another, from what the package itself publishes. */
async function upgrade(get: typeof fetch, line: string): Promise<string> {
  const [, name = '', from = '', to = ''] = /^(\S+?)(?:\s+from)?\s+[~^v]?(\d[\d.]*)\s*(?:to|->|→)?\s*[~^v]?(\d[\d.]*|latest)?$/i.exec(line.trim()) ?? [];
  if (!NPM.test(name) || !from) return 'Write an upgrade as "upgrade <package> <version in use> to <version wanted>".';
  const entry = await text(get, `https://registry.npmjs.org/${name.replace('/', '%2F')}`, 40_000_000);
  if (!entry) return `The releases of ${name} could not be read.`;
  let found: { 'dist-tags'?: Record<string, string>; versions?: Record<string, { peerDependencies?: Record<string, string>; engines?: Record<string, string> }>; repository?: { url?: string; directory?: string } | string };
  try { found = JSON.parse(entry); } catch { return `The releases of ${name} could not be read.`; }
  const all = Object.keys(found.versions ?? {}).filter((version) => !version.includes('-')).sort(laterRelease);
  const newest = (wanted: string) => (found.versions?.[wanted] ? wanted : all.filter((version) => version.startsWith(`${wanted}.`)).at(-1));
  const start = newest(from), end = !to || to === 'latest' ? found['dist-tags']?.latest : newest(to);
  if (!start || !end) return `${name} has no release ${start ? to : from}. Its newest is ${found['dist-tags']?.latest ?? 'not known'}.`;
  const repository = typeof found.repository === 'string' ? { url: found.repository } : found.repository;
  const repo = /github(?:\.com[/:]|:)([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[#/]|$)/.exec(repository?.url ?? '')?.[1];
  const folder = repository?.directory?.replace(/^\.?\/|\/$/g, '');
  const types = async (version: string) => {
    let files: Listed[] = [];
    try { files = (JSON.parse(await text(get, `https://data.jsdelivr.com/v1/packages/npm/${name}@${version}?structure=flat`)) as { files?: Listed[] }).files ?? []; } catch { return undefined; }
    const main = files.map((file) => file.name).filter((file) => /^\/(?:(?:dist|types|lib|build)\/)*(?:index|main)\.d\.[mc]?ts$/i.test(file)).sort((a, b) => a.length - b.length)[0];
    return main ? exportedNames(await text(get, `https://cdn.jsdelivr.net/npm/${name}@${version}${main}`)) : undefined;
  };
  const [before, after, ...logs] = await Promise.all([types(start), types(end), text(get, `https://cdn.jsdelivr.net/npm/${name}@${end}/CHANGELOG.md`),
    ...(repo ? [...(folder ? [`${folder}/CHANGELOG.md`] : []), 'CHANGELOG.md'].map((path) => text(get, `https://raw.githubusercontent.com/${repo}/HEAD/${path}`)) : [])]);
  let said = logs.map((log) => changesBetween(log, start, to && to !== 'latest' ? to : end)).find(Boolean) ?? '';
  if (!said && repo) {
    // Some projects write their changes only as GitHub releases.
    try {
      const releases = JSON.parse(await text(get, `https://api.github.com/repos/${repo}/releases?per_page=100`)) as Array<{ tag_name?: string; body?: string; prerelease?: boolean }>;
      said = changesBetween(releases.filter((release) => !release.prerelease && (!/@\d/.test(release.tag_name ?? '') || release.tag_name?.startsWith(`${name}@`))).map((release) => `# ${release.tag_name}\n${release.body ?? ''}`).join('\n'), start, to && to !== 'latest' ? to : end);
    } catch { /* told below */ }
  }
  const differs = (kind: 'peerDependencies' | 'engines') => {
    const [old, now] = [found.versions?.[start]?.[kind] ?? {}, found.versions?.[end]?.[kind] ?? {}];
    return Object.keys({ ...old, ...now }).filter((key) => old[key] !== now[key]).map((key) => `${key} ${old[key] ?? 'not needed'} → ${now[key] ?? 'not needed'}`);
  };
  const needs = [...differs('engines'), ...differs('peerDependencies')];
  const known = before?.size && after?.size ? { gone: [...before].filter((one) => !after.has(one)), fresh: [...after].filter((one) => !before.has(one)) } : undefined;
  const list = (names: string[]) => `${names.slice(0, 60).join(', ')}${names.length > 60 ? ` and ${names.length - 60} more` : ''}`;
  return [
    `Moving ${name} from ${start} to ${end} (material only):`,
    needs.length ? `What it needs changes: ${needs.join('; ')}.` : '',
    known?.gone.length ? `No longer given out by its main types: ${list(known.gone)}.` : '',
    known?.fresh.length ? `New in its main types: ${list(known.fresh)}.` : '',
    said ? `Its change log between them:\n${said}` : `Its change log says nothing readable between these releases. Look up its migration guide with "web: ${name} ${from} to ${to || end} migration guide".`,
  ].filter(Boolean).join('\n');
}

export async function readPackageDocs(wanted: readonly string[], get: typeof fetch = fetch): Promise<string> {
  const read = async (line: string) => {
    const moving = /^upgrade[ :]+(?:npm[ :]+)?(\S+\s.+)$/i.exec(line);
    if (moving) return upgrade(get, moving[1]!);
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
