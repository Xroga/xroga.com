/**
 * Files a change deletes or moves. The model names them once; what imported a moved file, and what the moved file itself
 * imports, is pointed at the new place here, so a move never has to be written out as whole files. The idea is the
 * file rename of a language server (as Serena uses one); the code is Xroga's.
 */
const SCRIPT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.css', '.scss'];
const LINKS = /((?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+|@import\s+(?:url\(\s*)?|\bnew\s+URL\(\s*)['"])([^'"\n]+)(?=['"])/g;
const PAGE_LINKS = /(\b(?:src|href)\s*=\s*['"])([^'"\n?#]+)(?=['"?#])/g;
const STYLE_LINKS = /(\burl\(\s*['"]?)([^'")\n?#]+)(?=['")?#])/g;
const PY_LINKS = /^([ \t]*(?:from|import)[ \t]+)(\.*[A-Za-z_][\w.]*)/gm;

const folder = (path: string) => path.split('/').slice(0, -1);
export const joined = (from: string, to: string): string => {
  const parts = to.startsWith('/') ? [] : folder(from);
  for (const part of to.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  return parts.join('/');
};
function relative(from: string, to: string): string {
  const here = folder(from), there = to.split('/');
  let same = 0;
  while (same < here.length && same < there.length - 1 && here[same] === there[same]) same++;
  return '../'.repeat(here.length - same) + there.slice(same).join('/');
}

/** `move` and `remove` blocks of a reply. */
export const fileBlocks = /^```(move|remove)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;
export function readFileChanges(text: string): { moves: Array<[string, string]>; removed: string[] } {
  const moves: Array<[string, string]> = [], removed: string[] = [];
  const bare = (path: string) => path.trim().replace(/^[-*][ \t]+/, '').replace(/^["'`](.*)["'`]$/, '$1').replace(/^\.\//, '');
  for (const [, kind, body] of text.matchAll(fileBlocks)) for (const line of body!.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (kind === 'remove') { removed.push(bare(line)); continue; }
    // A path may hold spaces, so an arrow parts the two when there is one.
    const pair = /\s(?:->|=>|→)\s/.test(line) ? line.split(/\s(?:->|=>|→)\s/) : line.trim().replace(/^[-*][ \t]+/, '').split(/\s+/);
    if (pair.length === 2 && bare(pair[0]!) !== bare(pair[1]!)) moves.push([bare(pair[0]!), bare(pair[1]!)]);
  }
  return { moves, removed: [...new Set(removed)] };
}

/**
 * The text of a file with its links following the moved files. `was` is where the file stood and `now` where it stands;
 * `paths` are the files as they stood before the move.
 */
export function relinked(content: string, was: string, now: string, moves: ReadonlyMap<string, string>, paths: ReadonlySet<string>): string {
  if (was === now && ![...moves.keys()].some((path) => content.includes(path.split('/').at(-1)!.replace(/\.[^.]+$/, '')) || /\/(?:index\.\w+|__init__\.py)$/.test(path))) return content;
  const follow = (spec: string, plain: boolean): string => {
    if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(spec)) return spec;
    const alias = /^[@~#]\//.test(spec) ? spec.slice(0, 2) : '';
    const dotted = spec.startsWith('.'), rooted = spec.startsWith('/');
    if (!alias && !dotted && !rooted && !plain) return spec;
    // ".js" in a TypeScript import names the ".ts" file beside it.
    const written = /\.[mc]?jsx?$/.exec(spec)?.[0] ?? '';
    for (const [base, ending] of written ? [[spec, ''], [spec.slice(0, -written.length), written]] as const : [[spec, '']] as const) {
      for (const added of ['', ...SCRIPT, ...SCRIPT.map((one) => '/index' + one)]) {
        let home = '', target = '';
        if (alias) {
          const end = base.slice(2) + added, hits = [...paths].filter((path) => path === end || path.endsWith('/' + end));
          if (hits.length !== 1) continue;
          target = hits[0]!;
          home = target.slice(0, target.length - end.length);
        } else target = joined(was, base) + added;
        if (!paths.has(target)) continue;
        const next = moves.get(target) ?? target;
        if (next === target && (was === now || alias || rooted)) return spec;
        let to = next;
        if (added.startsWith('/index')) to = /\/index\.\w+$/.test(next) ? next.replace(/\/index\.\w+$/, '') : next.replace(/\.\w+$/, '');
        else if (added) to = next.replace(/\.\w+$/, '');
        to += ending;
        if (alias) return to.startsWith(home) ? alias + to.slice(home.length) : (near(relative(now, to)));
        if (rooted) return '/' + to;
        const path = relative(now, to);
        return dotted || path.startsWith('.') ? near(path) : path;
      }
    }
    return spec;
  };
  const near = (path: string) => (path.startsWith('.') ? path : './' + path);
  if (now.endsWith('.py')) return content.replace(PY_LINKS, (whole, lead: string, module: string) => {
    const dots = /^\.*/.exec(module)![0].length, rest = module.slice(dots).replace(/\./g, '/');
    const base = dots ? joined(was, '../'.repeat(dots - 1) + rest) : rest;
    for (const end of ['.py', '/__init__.py']) {
      const hits = dots ? [base + end].filter((path) => paths.has(path)) : [...paths].filter((path) => path === base + end || path.endsWith('/' + base + end));
      if (hits.length !== 1) continue;
      const next = moves.get(hits[0]!) ?? hits[0]!, home = dots ? '' : hits[0]!.slice(0, hits[0]!.length - base.length - end.length);
      if (next === hits[0] && (was === now || !dots)) return whole;
      const module_ = (path: string) => path.replace(/(?:\/__init__)?\.py$/, '').replace(/\//g, '.');
      if (!dots) return next.startsWith(home) ? lead + module_(next.slice(home.length)) : whole;
      const path = relative(now, next), up = /^(?:\.\.\/)*/.exec(path)![0];
      return lead + '.'.repeat(up.length / 3 + 1) + module_(path.slice(up.length));
    }
    return whole;
  });
  const put = (plain: boolean) => (_whole: string, lead: string, spec: string) => lead + follow(spec, plain);
  let next = content.replace(LINKS, put(/\.(?:css|scss|less)$/i.test(now)));
  if (/\.(?:html?|vue|svelte|astro)$/i.test(now)) next = next.replace(PAGE_LINKS, put(true));
  if (/\.(?:css|scss|less|html?|vue|svelte)$/i.test(now)) next = next.replace(STYLE_LINKS, put(true));
  return next;
}
