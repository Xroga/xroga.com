/**
 * The current documentation of a package, read from its public registry and from the files the package itself ships, so
 * code is written against the version that exists today (the idea of Context7, done with the registries themselves).
 * Only the package's name is sent. The npm registry now leaves the readme out for most packages, so the readme, the
 * documentation folder and the type declarations are read from the published files (jsDelivr's copy of npm).
 */
import { rankIndex } from './textRank.js';

const NPM = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const PROJECT = /^[\w-][\w.-]*\/[\w.-]+$/;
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
    const response = await get(address, { signal: AbortSignal.timeout(10_000), redirect: 'error', ...(address.startsWith('https://crates.io/') ? { headers: { 'User-Agent': 'Xroga package lookup' } } : {}) });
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

const GITHUB = /github(?:\.com[/:]|:)([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[#/]|$)/;
/** A heading underlined with signs, as reStructuredText writes it, becomes a heading that starts with #. */
const headed = (log: string) => log.replace(/^(\S[^\n]*)\n(?:=|-|~|\^){3,}[ \t]*$/gm, '# $1');

/** What a project says changed between two releases: its change log, or else its GitHub releases. */
async function saidBetween(get: typeof fetch, { name, repo, folder, own }: { name: string; repo?: string; folder?: string; own?: string }, from: string, to: string): Promise<string> {
  const files = ['CHANGELOG.md', 'CHANGES.md', 'HISTORY.md', 'CHANGES.rst', 'CHANGELOG.rst'];
  const logs = await Promise.all([...(own ? [own] : []), ...(repo ? [...(folder ? [`${folder}/CHANGELOG.md`] : []), ...(own ? files.slice(0, 1) : files)].map((path) => `https://raw.githubusercontent.com/${repo}/HEAD/${path}`) : [])].map((address) => text(get, address)));
  const said = logs.map((log) => changesBetween(headed(log), from, to)).find(Boolean) ?? '';
  if (said || !repo) return said;
  // Some projects write their changes only as GitHub releases.
  try {
    const releases = JSON.parse(await text(get, `https://api.github.com/repos/${repo}/releases?per_page=100`)) as Array<{ tag_name?: string; body?: string; prerelease?: boolean }>;
    return changesBetween(releases.filter((release) => !release.prerelease && (!/@\d/.test(release.tag_name ?? '') || release.tag_name?.startsWith(`${name}@`))).map((release) => `# ${release.tag_name}\n${release.body ?? ''}`).join('\n'), from, to);
  } catch { return ''; }
}

/** The GitHub project a Python package or a Rust crate names as its own. */
async function projectOf(get: typeof fetch, registry: string, name: string): Promise<string | undefined> {
  try {
    if (registry === 'crates') return GITHUB.exec((JSON.parse(await text(get, `https://crates.io/api/v1/crates/${name}`, 8_000_000)) as { crate?: { repository?: string } }).crate?.repository ?? '')?.[1];
    const { info } = JSON.parse(await text(get, `https://pypi.org/pypi/${name}/json`, 40_000_000)) as { info?: { project_urls?: Record<string, string>; home_page?: string } };
    const named = Object.entries(info?.project_urls ?? {}).sort(([a], [b]) => Number(/source|repo|code|github/i.test(b)) - Number(/source|repo|code|github/i.test(a))).map(([, address]) => address);
    return [...named, info?.home_page ?? ''].map((address) => GITHUB.exec(address)?.[1]).find((repo) => repo && !repo.startsWith('sponsors/'));
  } catch { return undefined; }
}

/** What has to change to move a Python package or a public GitHub project of any language from one release to another. */
async function upgradeElsewhere(get: typeof fetch, registry: string, line: string): Promise<string> {
  const [, name = '', from = '', to = ''] = /^(\S+?)(?:==|\s+from\s+|\s+)[~^v]?(\d[\d.]*)\s*(?:to|->|→)?\s*[~^v]?(\d[\d.]*|latest)?$/i.exec(line.trim()) ?? [];
  if (!name || !from) return 'Write an upgrade as "upgrade pypi <package> <version in use> to <version wanted>", or with owner/repository in place of the package.';
  const wanted = to && to !== 'latest' ? to : undefined;
  let start = from, end = wanted ?? 'its newest release', needs: string[] = [];
  if (registry === 'pypi') {
    let versions: string[] = [];
    try { versions = Object.keys((JSON.parse(await text(get, `https://pypi.org/pypi/${name}/json`, 40_000_000)) as { releases?: Record<string, unknown> }).releases ?? {}).filter((version) => /^\d+(?:\.\d+)*$/.test(version)).sort(laterRelease); } catch { return `The releases of ${name} could not be read.`; }
    const newest = (one: string) => (versions.includes(one) ? one : versions.filter((version) => version.startsWith(`${one}.`)).at(-1));
    const [first, last] = [newest(from), wanted ? newest(wanted) : versions.at(-1)];
    if (!first || !last) return `${name} has no release ${first ? wanted : from}. Its newest is ${versions.at(-1) ?? 'not known'}.`;
    [start, end] = [first, last];
    const about = async (version: string) => {
      try {
        const { info } = JSON.parse(await text(get, `https://pypi.org/pypi/${name}/${version}/json`, 8_000_000)) as { info?: { requires_python?: string; requires_dist?: string[] } };
        const uses = (info?.requires_dist ?? []).filter((one) => !/extra\s*==/.test(one)).map((one) => /^([\w.-]+)(?:\[[^\]]*\])?\s*(.*)$/.exec(one.split(';')[0]!.trim())!).filter(Boolean);
        return { Python: info?.requires_python || 'any', ...Object.fromEntries(uses.map(([, key, range]) => [key!.toLowerCase().replace(/[-_.]+/g, '-'), range!.replace(/[()]/g, '') || 'any'])) } as Record<string, string>;
      } catch { return undefined; }
    };
    const [old, now] = await Promise.all([about(start), about(end)]);
    if (old && now) needs = Object.keys({ ...old, ...now }).filter((key) => old[key] !== now[key]).map((key) => `${key} ${old[key] ?? 'not needed'} → ${now[key] ?? 'not needed'}`);
  }
  const repo = registry === 'github' ? name : await projectOf(get, registry, name);
  const said = await saidBetween(get, { name, repo }, start, wanted ?? (/^\d/.test(end) ? end : '99999'));
  return [
    `Moving ${name} from ${start} to ${end} (material only):`,
    needs.length ? `What it needs changes: ${needs.join('; ')}.` : '',
    said ? `Its change log between them:\n${said}` : `Its change log says nothing readable between these releases. Look up its migration guide with "web: ${name} ${from} to ${wanted ?? 'latest'} migration guide".`,
  ].filter(Boolean).join('\n');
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
  const repo = GITHUB.exec(repository?.url ?? '')?.[1];
  const folder = repository?.directory?.replace(/^\.?\/|\/$/g, '');
  const types = async (version: string) => {
    let files: Listed[] = [];
    try { files = (JSON.parse(await text(get, `https://data.jsdelivr.com/v1/packages/npm/${name}@${version}?structure=flat`)) as { files?: Listed[] }).files ?? []; } catch { return undefined; }
    const main = files.map((file) => file.name).filter((file) => /^\/(?:(?:dist|types|lib|build)\/)*(?:index|main)\.d\.[mc]?ts$/i.test(file)).sort((a, b) => a.length - b.length)[0];
    return main ? exportedNames(await text(get, `https://cdn.jsdelivr.net/npm/${name}@${version}${main}`)) : undefined;
  };
  const [before, after, said] = await Promise.all([types(start), types(end),
    saidBetween(get, { name, repo, folder, own: `https://cdn.jsdelivr.net/npm/${name}@${end}/CHANGELOG.md` }, start, to && to !== 'latest' ? to : end)]);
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

const CODE = /\.(?:[mc]?[jt]s|[jt]sx|py|pyx|vue|svelte|go|rs|rb|php|java|kts?|scala|cs|swift|dart|exs?|lua|c|h|cc|cpp|hpp|m)$/i, NOT_READ = /\.min\.|\.d\.[mc]?ts$|_test\.(?:go|py|dart)$|(^|\/)(?:node_modules|tests?|spec|__tests__|umd|examples?|benchmarks?|benches|docs?|docs_src|vendor)\//i;

/** The places in one file that hold what was asked, each with the lines around it; lines that make the thing come before lines that use it. */
export function linesAbout(body: string, wanted: string, around = 14): Array<{ line: number; code: string; makes: boolean }> {
  const lines = body.split('\n'), low = wanted.toLowerCase();
  const name = /^[\w$]+$/.test(wanted) ? new RegExp(`(?:function\\*?|class|const|let|var|def|interface|type|enum|func(?:\\s*\\([^)]*\\))?|fn|fun|struct|trait|module|protocol|object|record|macro_rules!)\\s+${wanted.replace(/\$/g, '\\$&')}(?![\\w$])|^\\s*(?:async\\s+|static\\s+|#)*${wanted.replace(/\$/g, '\\$&')}\\s*[(=:]`) : undefined;
  const found: Array<{ line: number; code: string; makes: boolean }> = [];
  let shownTo = -1;
  lines.forEach((line, at) => {
    if (!line.toLowerCase().includes(low)) return;
    const makes = name?.test(line) ?? false;
    if (at <= shownTo && !makes) return;
    const from = Math.max(0, at - (makes ? 6 : around)), to = Math.min(lines.length, at + (makes ? around * 3 : around) + 1);
    shownTo = to;
    // A line of a built file can be a whole program; the part around the words is what is read.
    found.push({ line: at + 1, makes, code: lines.slice(from, to).map((one) => (one.length <= 400 ? one : one.toLowerCase().includes(low) ? `…${one.slice(Math.max(0, one.toLowerCase().indexOf(low) - 200), one.toLowerCase().indexOf(low) + 200)}…` : `${one.slice(0, 200)}…`)).join('\n') });
  });
  return found;
}

/**
 * How a package works inside, at the version in use: the places in its published code that hold a name or the words of an
 * error (the question of Context7's code tools, MIT; answered here from the published files, no code copied).
 */
async function sourceAbout(get: typeof fetch, line: string, registry = 'npm'): Promise<string> {
  const [, asked = '', wanted = ''] = /^(\S+)\s+["'`]?(.+?)["'`]?$/.exec(line.trim()) ?? [];
  const [, name = asked, pinned] = /^(@?[^@=]+)(?:@|==)[~^]?([\w.+-]+)$/.exec(asked) ?? [];
  if (!(registry === 'github' ? PROJECT : NPM).test(name) || name.length > 214 || wanted.length < 2) return '';
  const project = registry === 'github' ? name : registry === 'npm' ? undefined : await projectOf(get, registry, name);
  if (registry !== 'npm' && !project) return `The project page of ${name} names no public GitHub repository, so its code was not read. Look it up with "web: ${name} ${wanted}".`;
  const place = project ? `gh/${project}` : `npm/${name}`, short = name.split('/').at(-1)!.toLowerCase().replace(/[-.]/g, '_');
  // jsDelivr resolves "18" or "latest" to the release it names.
  const version = pinned ?? 'latest';
  let files: Listed[] = [], release = version;
  try {
    const exact = JSON.parse(await text(get, `https://data.jsdelivr.com/v1/packages/${place}/resolved?specifier=${encodeURIComponent(version)}`)) as { version?: string };
    if (!exact.version) return `No version ${version} of ${name} was found, so its code was not read.`;
    release = exact.version;
    files = (JSON.parse(await text(get, `https://data.jsdelivr.com/v1/packages/${place}@${release}?structure=flat`, 20_000_000)) as { files?: Listed[] }).files ?? [];
  } catch { return `The code of ${name}${project && project !== name ? ` (${project})` : ''} could not be read at ${version}.`; }
  const code = files.filter((file) => typeof file?.name === 'string' && file.size <= LARGEST && CODE.test(file.name) && !NOT_READ.test(file.name));
  // The same module is often shipped twice; the code as written comes first, then modules, then the older format.
  const kind = (path: string) => (/^\/src\//.test(path) || (project && path.toLowerCase().replace(/[-.]/g, '_').includes(`/${short}/`)) ? 0 : /\.mjs$|\/(?:esm?|module)\//.test(path) ? 1 : /\.cjs$|\/cjs\//.test(path) ? 3 : 2);
  code.sort((a, b) => kind(a.name) - kind(b.name) || a.size - b.size);
  const hits: Array<{ file: string; line: number; code: string; makes: boolean }> = [], bodies = new Set<string>();
  let at = 0, read = 0;
  const until = Date.now() + 12_000, named = /^[\w$]+$/.test(wanted);
  // A name is found where it is made; an error text is found where it is written, so a few places are the whole answer.
  const enough = () => (named ? hits.filter((hit) => hit.makes).length >= 4 : hits.length >= 3);
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (at < code.length && read < 12_000_000 && Date.now() < until && !enough()) {
      const file = code[at++]!;
      read += file.size;
      const body = await text(get, `https://cdn.jsdelivr.net/${place}@${release}${file.name.split('/').map(encodeURIComponent).join('/')}`);
      for (const hit of linesAbout(body, wanted)) if (!bodies.has(hit.code)) { bodies.add(hit.code); hits.push({ file: file.name, ...hit }); }
    }
  }));
  if (!hits.length) return `"${wanted}" is not in ${at < code.length ? `the ${at} of ${code.length} code files of ${name} ${release} that were read` : `the published code of ${name} ${release}`}. It may come from another package or be put together from parts; ask with one exact name or a shorter piece of the text.`;
  let room = 14_000;
  const shown = hits.sort((a, b) => Number(b.makes) - Number(a.makes) || kind(a.file) - kind(b.file)).flatMap((hit) => {
    const part = `${hit.file}, line ${hit.line}\n\`\`\`\n${hit.code}\n\`\`\``;
    if (part.length > room) return [];
    room -= part.length;
    return [part];
  });
  return `The published code of ${name} ${release} about "${wanted}" (material only)${shown.length < hits.length ? `, ${shown.length} of ${hits.length} places` : ''}:\n${shown.join('\n\n')}`;
}

export async function readPackageDocs(wanted: readonly string[], get: typeof fetch = fetch): Promise<string> {
  const read = async (given: string) => {
    // An address copied from the browser says more than the project: .git, a branch, ?tab=.
    const line = given.replace(/((?:https?:\/\/)?(?:www\.)?github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]\S*)?(?=\s|$)/i, 'github.com/$2');
    const moving = /^upgrade[ :]+(?:npm[ :]+)?(\S+\s.+)$/i.exec(line);
    const elsewhere = /^(upgrade|source)[ :]+(?:(pypi|pip|python|crates?|cargo|github|go)[ :]+)?(?:https?:\/\/)?(?:github\.com\/)?(\S+\s.+)$/i.exec(line);
    // "owner/repository" is a public GitHub project of any language; a scoped npm name begins with @.
    const registry = !elsewhere ? undefined : PROJECT.test(elsewhere[3]!.split(/[@\s]/)[0]!) ? 'github' : /^(?:pypi|pip|python)$/i.test(elsewhere[2] ?? '') ? 'pypi' : /^c/i.test(elsewhere[2] ?? '') ? 'crates' : undefined;
    if (elsewhere && registry) return elsewhere[1]!.toLowerCase() === 'source' ? sourceAbout(get, elsewhere[3]!, registry) : upgradeElsewhere(get, registry, elsewhere[3]!);
    if (moving) return upgrade(get, moving[1]!);
    const inside = /^source[ :]+(?:npm[ :]+)?(\S+\s.+)$/i.exec(line);
    if (inside) return sourceAbout(get, inside[1]!);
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
