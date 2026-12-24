/**
 * A rename or a rewrite rule reaches the files of a repository the model was never shown. It names the change once; the
 * files that use the thing are found and changed here. A name is followed through imports, so another component's own
 * `handleClick` stays as it is, and what could not be told apart is said instead of changed. The ideas are Serena's
 * rename through references and ast-grep's rewrite; the code is Xroga's.
 */
import { dependents, importers } from './codeMap.js';
import { relinked } from './fileMoves.js';
import { applyEdit } from './builderEdits.js';
import { renamed, SECRET_FILE } from './browserBuilderStep.js';
import { rewriteFiles, tokenize } from './structuralRewrite.js';
import { findSymbol } from './symbolIndex.js';

export interface Everywhere { renames: Array<[string, string]>; rewrites: Array<{ search: string; replace: string; only?: string[]; found: number }>; /** Files that moved, old path and new. */ moves?: Array<[string, string]>; /** Edits to files of which the model saw only a part. */ edits?: Array<{ path: string; search: string; replace: string }> }
export interface Across { before: Record<string, string>; after: Record<string, string>; problems: string[]; notes: string[] }

type Snapshot = ReadonlyArray<{ path: string; content: string }>;
/** Languages whose imports can be followed; in others a name is followed only when one place defines it. */
const IMPORTS = /\.(?:[cm]?[jt]sx?|vue|svelte|py)$/i;
const escape = (name: string) => name.replace(/[$]/g, '\\$&');

/** Every use of a name in code, leaving strings and comments. Undefined when the file could not be read safely. */
function renameTokens(content: string, path: string, from: string, to: string): string | undefined {
  const read = tokenize(content, path);
  if (!read) return;
  let out = '', at = 0;
  const put = (start: number, end: number, text: string) => { out += content.slice(at, start) + text; at = end; };
  for (const token of read.tokens) {
    if (token.kind === 'word' && token.text === from) put(token.start, token.end, to);
    // The code inside a template text is code too.
    else if (token.kind === 'string' && token.text.startsWith('`') && token.text.includes('${')) {
      const next = token.text.replace(/\$\{[^{}`]*\}/g, (part) => renamed(part, [[from, to]]));
      if (next !== token.text) put(token.start, token.end, next);
    }
  }
  return out + content.slice(at);
}

/** Whether the file brings the name in from elsewhere, or reads it from something it brought in. */
const takesName = (content: string, name: string) => {
  const n = `(?<![\\w$])${escape(name)}(?![\\w$])`;
  return new RegExp(`(?:^|\\n)[ \\t]*(?:import|export)\\b[^;'"]*?${n}|(?:^|\\n)[ \\t]*from[ \\t]+[\\w.]+[ \\t]+import[^\\n]*(?:\\n[ \\t]+[^\\n]*)*?${n}|\\{[^{}]*${n}[^{}]*\\}\\s*=\\s*(?:await\\s+)?(?:require|import)\\s*\\(|\\.${escape(name)}(?![\\w$])`).test(content);
};

/** An import or export that carries the name, or everything of a file. */
const carries = (content: string, path: string, name: string) => {
  const n = new RegExp(`(?<![\\w$])${escape(name)}(?![\\w$])`);
  const found = path.endsWith('.py') ? content.match(/^[ \t]*(?:from[ \t]+\S+[ \t]+import[ \t]+(?:\([^)]*\)|[^\n]+)|import[ \t]+[^\n]+)/gm)
    : content.match(/\b(?:import|export)\b[^;'"]*?\bfrom\s*['"][^'"\n]+['"]|(?:const|let|var)\s*[^=;]+=\s*(?:await\s+)?(?:require|import)\s*\(\s*['"][^'"\n]+['"]\s*\)/g);
  return (found ?? []).filter((line) => n.test(line.replace(/(?:from\s*)?['"][^'"]*['"]\)?$/, '')) || /\*/.test(line) || (path.endsWith('.py') ? /^\s*import\b/.test(line) : /^(?:const|let|var)\s+[\w$]+\s*=/.test(line))).join('\n');
};

/** Files that still bring in a name a change took away. Each is found through its imports, so the same word elsewhere is not one. */
export function usesOfRemoved(snapshot: Snapshot, removed: ReadonlyArray<{ path: string; name: string }>, held: Readonly<Record<string, string>> = {}): Array<{ path: string; name: string; files: string[] }> {
  const open = [...snapshot.filter((file) => held[file.path] === undefined), ...Object.entries(held).map(([path, content]) => ({ path, content }))].filter((file) => !SECRET_FILE.test(file.path));
  const deleted = new Set(removed.flatMap((item) => (item.name === '*' ? [item.path] : [])));
  return removed.flatMap(({ path, name }) => {
    // A whole file that was deleted: anything that still imports it is broken, whatever it takes from it.
    if (name === '*') {
      const files = importers(open.some((file) => file.path === path) ? open : [...open, { path, content: '' }], path).filter((user) => !deleted.has(user));
      return files.length ? [{ path, name, files }] : [];
    }
    if (!open.some((file) => file.content.includes(name) && file.path !== path)) return [];
    const thin = open.map((file) => ({ path: file.path, content: /package\.json$/.test(file.path) || !IMPORTS.test(file.path) ? file.content : carries(file.content, file.path, name) }));
    const users = new Set(dependents(thin, [path]).flatMap((item) => item.files));
    const files = open.filter((file) => users.has(file.path) && takesName(file.content, name)).map((file) => file.path);
    return files.length ? [{ path, name, files }] : [];
  });
}

/** `held` are files this build already changed, as they are now: they stand in for what the branch still has. */
export function acrossRepository(snapshot: Snapshot, change: Everywhere, shown: ReadonlySet<string>, held: Readonly<Record<string, string>> = {}): Across {
  const open = [...snapshot.filter((file) => held[file.path] === undefined), ...Object.entries(held).map(([path, content]) => ({ path, content }))].filter((file) => !SECRET_FILE.test(file.path));
  const before: Record<string, string> = {}, now: Record<string, string> = {};
  for (const file of open) if (!shown.has(file.path)) before[file.path] = now[file.path] = file.content;
  const problems: string[] = [], notes: string[] = [];
  apply(open, now, change, shown, problems, notes);
  const changed = Object.keys(now).filter((path) => now[path] !== before[path]);
  return { before: Object.fromEntries(changed.map((path) => [path, before[path]!])), after: Object.fromEntries(changed.map((path) => [path, now[path]!])), problems, notes };
}

function apply(open: Snapshot, now: Record<string, string>, everywhere: Everywhere, shown: ReadonlySet<string>, problems: string[], notes: string[]): void {
  for (const { path, ...edit } of everywhere.edits ?? []) {
    if (now[path] === undefined) { problems.push(`${path} could not be read, so the change to it was not made.`); continue; }
    const done = applyEdit(now[path]!, edit);
    if ('problem' in done) problems.push(`A change to ${path} was not made: ${done.problem}`);
    else now[path] = done.content;
  }
  if (everywhere.moves?.length) {
    const moves = new Map(everywhere.moves), paths = new Set([...open.map((file) => file.path), ...shown, ...moves.keys()]);
    for (const path of Object.keys(now)) if (!moves.has(path)) now[path] = relinked(now[path]!, path, path, moves, paths);
  }
  for (const [from, to] of everywhere.renames) {
    const word = new RegExp(`(?<![\\w$-])${escape(from)}(?![\\w$-])`);
    const holding = Object.keys(now).filter((path) => word.test(now[path]!));
    if (!holding.length) continue;
    // A name with a dash is a class, id or attribute: it is written the same way wherever it is used.
    if (from.includes('-')) { for (const path of holding) now[path] = renamed(now[path]!, [[from, to]]); continue; }
    const homes = [...new Set(findSymbol(open, from, 50).definitions.map((hit) => hit.path))];
    // Which one is meant: the one the model saw, or the only one there is. A guess would rename the uses and not the thing.
    const seen = homes.filter((path) => shown.has(path));
    const meant = seen.length ? seen : homes.length < 2 ? homes : undefined;
    if (!meant) { problems.push(`“${from}” is defined in ${homes.slice(0, 8).join(', ')}, and it is not known which one is meant, so the files you were not shown were left as they are. Read the one you mean, then rename it.`); continue; }
    const using = (paths: readonly string[]) => new Set(dependents(open, paths).flatMap((item) => item.files));
    const users = using(meant), others = using(homes.filter((path) => !meant.includes(path)));
    const kept: string[] = [];
    for (const path of holding) {
      const only = homes.length === 1;
      const same = homes.includes(path) ? meant.includes(path) : IMPORTS.test(path) ? users.has(path) && !others.has(path) && takesName(now[path]!, from) : only;
      if (!same) { kept.push(path); continue; }
      if (new RegExp(`(?<![\\w$-])${escape(to)}(?![\\w$-])`).test(now[path]!)) { problems.push(`${path} uses “${from}” and already has something named “${to}”, so it was left as it is. Read it and make this change by hand.`); continue; }
      const next = renameTokens(now[path]!, path, from, to);
      if (next === undefined) problems.push(`${path} uses “${from}” but could not be read safely, so it was left as it is. Read it and make this change by hand.`);
      else now[path] = next;
    }
    if (kept.length) notes.push(`“${from}” also appears in ${kept.slice(0, 12).join(', ')}${kept.length > 12 ? ` and ${kept.length - 12} more` : ''}, where it is not the same thing or that could not be told, so it was left there`);
  }

  if (everywhere.rewrites.length) {
    const done = rewriteFiles(now, everywhere.rewrites);
    Object.assign(now, done.changed);
    problems.push(...done.problems);
    everywhere.rewrites.forEach((rule, index) => {
      if (!rule.found && !done.counts[index] && !done.problems.length) problems.push(`The rewrite of “${rule.search.trim().slice(0, 120)}” fits nowhere in the repository. Check how the code is really written.`);
    });
  }
}
