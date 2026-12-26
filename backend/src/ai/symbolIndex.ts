/**
 * Where a name is defined and where it is used, found in a repository snapshot already held in memory. It reads the
 * text itself (no language server is started, so it runs for any language and costs no time to warm up), and it is
 * Xroga's own code; the idea of asking for symbols instead of grep lines comes from agents such as Serena.
 */
import { around, partsOf } from './symbolParts.js';

export interface SymbolHit { path: string; line: number; text: string; /** The definition it stands in, or the lines it spans. */ within?: string }
export interface SymbolReport { name: string; definitions: SymbolHit[]; references: Array<{ path: string; count: number; first: SymbolHit }> }

type Snapshot = ReadonlyArray<{ path: string; content: string }>;

const escape = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A line that introduces the name, in the common languages. */
const definition = (name: string): RegExp => {
  const n = escape(name);
  return new RegExp([
    `^\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:function\\*?|class|interface|enum|namespace|struct|trait|object|record|protocol|extension)\\s+${n}\\b`,
    `^\\s*(?:export\\s+)?(?:declare\\s+)?(?:const|let|var|val|final)\\s+${n}\\b\\s*(?::[^=]*)?[=;:]`,
    `^\\s*(?:export\\s+)?type\\s+${n}\\b\\s*[=<]`,
    `^\\s*(?:pub(?:\\([a-z]+\\))?\\s+)?(?:async\\s+)?(?:fn|def|func|fun|sub|proc)\\s+(?:\\([^)]*\\)\\s*)?${n}\\b`,
    `^\\s*(?:(?:public|private|protected|internal|static|final|override|async|abstract|virtual)\\s+)+(?!return\\b)[\\w<>\\[\\],.?]+\\s+${n}\\s*\\(`,
    `^\\s*${n}\\s*=\\s*(?:lambda|\\(|function|async)`,
    `^\\s*(?:\\.|#)${n}\\b[^;{]*\\{`,
    `\\bid\\s*=\\s*["']${n}["']`,
    `^\\s*(?:get|set|static|async)?\\s*${n}\\s*\\([^)]*\\)\\s*(?::[^{]+)?\\{`,
  ].join('|'));
};

const SKIP = /(^|\/)(node_modules|dist|build|\.next|coverage|vendor)\/|\.(lock|map|min\.js|png|jpe?g|gif|webp|ico|woff2?|pdf|zip)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i;

/** Names that are worth looking up: a word, not a sentence. */
export const isSymbolName = (text: string) => /^[A-Za-z_$][\w$.-]{0,80}$/.test(text.trim());

export function findSymbol(snapshot: Snapshot, rawName: string, limit = 8): SymbolReport {
  const name = rawName.trim().replace(/^[.#]/, (mark) => mark);
  const bare = name.replace(/^[.#]/, '');
  const isDefinition = definition(bare);
  const word = new RegExp(`(?<![\\w$])${escape(bare)}(?![\\w$])`);
  const definitions: SymbolHit[] = [];
  const references: SymbolReport['references'] = [];
  for (const file of snapshot) {
    if (SKIP.test(file.path)) continue;
    const lines = file.content.split('\n');
    let count = 0;
    let first: SymbolHit | undefined;
    for (let index = 0; index < lines.length; index++) {
      const text = lines[index]!;
      if (!text.includes(bare) || !word.test(text)) continue;
      if (isDefinition.test(text)) { if (definitions.length < limit * 2) definitions.push({ path: file.path, line: index + 1, text: text.trim().slice(0, 160) }); continue; }
      count++;
      first ??= { path: file.path, line: index + 1, text: text.trim().slice(0, 160) };
    }
    if (count && first) references.push({ path: file.path, count, first });
  }
  references.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
  const at = (path: string) => partsOf(snapshot.find((file) => file.path === path)!.content);
  for (const hit of definitions.slice(0, limit)) { const part = around(at(hit.path), hit.line)?.part; if (part?.line === hit.line && part.end > part.line) hit.within = `lines ${part.line}-${part.end}`; }
  for (const { first } of references.slice(0, limit)) first.within = around(at(first.path), first.line)?.name;
  return { name: bare, definitions: definitions.slice(0, limit), references: references.slice(0, limit) };
}

/** Classes and types that extend or implement the name: a change to it reaches them. */
function builtOn(snapshot: Snapshot, name: string): string[] {
  const shape = new RegExp(`\\b(?:class|interface|struct|record|trait|object)\\s+([A-Za-z_$][\\w$]*)[^\\n{]*(?:extends|implements|:|\\(|with|,)[^\\n{]*(?<![\\w$])${escape(name)}(?![\\w$])|\\bimpl(?:<[^>]*>)?\\s+${escape(name)}\\s+for\\s+(\\w+)`, 'g');
  return snapshot.filter((file) => !SKIP.test(file.path) && file.content.includes(name)).flatMap((file) => Array.from(file.content.matchAll(shape), (hit) => `${hit[1] ?? hit[2]} in ${file.path}:${file.content.slice(0, hit.index).split('\n').length}`)).slice(0, 12);
}

/** A short map of the asked-for names, for the model to read before it opens any file. */
export function symbolNotes(snapshot: Snapshot, names: readonly string[], cap = 6_000): string {
  const out: string[] = [];
  for (const asked of names.filter(isSymbolName).slice(0, 5)) {
    const report = findSymbol(snapshot, asked);
    if (!report.definitions.length && !report.references.length) continue;
    out.push(`${report.name}\n` + [
      ...report.definitions.map((hit) => `  defined at ${hit.path}:${hit.line}${hit.within ? ` (${hit.within})` : ''}  ${hit.text}`),
      ...report.references.map((use) => `  used in ${use.path} (${use.count}x, first at line ${use.first.line}${use.first.within ? ` in ${use.first.within}` : ''})  ${use.first.text}`),
      ...builtOn(snapshot, report.name).map((line) => `  extended or implemented by ${line}`),
    ].join('\n'));
  }
  return out.length ? ('Where these names are defined and used in the repository:\n' + out.join('\n\n')).slice(0, cap) : '';
}

/** Paths ordered so the files that define the name come before the files that only use it. */
export function rankedBySymbol(snapshot: Snapshot, name: string): string[] {
  if (!isSymbolName(name)) return [];
  const report = findSymbol(snapshot, name, 20);
  return [...new Set([...report.definitions.map((hit) => hit.path), ...report.references.map((use) => use.path)])];
}

const DEFINED_NAME = /^[ \t]*(?:export\s+(?:default\s+)?)?(?:(?:public|private|protected|internal|static|final|abstract|sealed|async|pub)\s+)*(?:function\*?|class|interface|type|enum|const|let|def|func|fn|struct|trait|record|module)\s+([A-Za-z_$][\w$]*)/gm;

/**
 * How much the rest of the project relies on each file (the ranking behind Aider's repository map): a file is
 * important when files that are themselves important use the names it defines. A short PageRank over the
 * "uses a name defined in" links. A name defined in many files counts for less, a file using its own names
 * counts for nothing. Returns a score per path; files outside the graph score 0.
 */
export function rankedByUse(snapshot: Snapshot, rounds = 12): Map<string, number> {
  const files = snapshot.filter((file) => !SKIP.test(file.path));
  const definedIn = new Map<string, string[]>();
  for (const file of files) {
    for (const match of file.content.matchAll(DEFINED_NAME)) {
      const name = match[1]!;
      if (name.length < 3) continue;
      const list = definedIn.get(name) ?? [];
      if (!list.includes(file.path)) list.push(file.path);
      definedIn.set(name, list);
    }
  }
  // links[user] = files it relies on, with a weight
  const links = new Map<string, Map<string, number>>();
  for (const file of files) {
    const used = new Set(file.content.match(/[A-Za-z_$][\w$]{2,}/g) ?? []);
    const out = new Map<string, number>();
    for (const name of used) {
      const owners = definedIn.get(name);
      if (!owners || owners.length > 5) continue;
      for (const owner of owners) if (owner !== file.path) out.set(owner, (out.get(owner) ?? 0) + 1 / owners.length);
    }
    if (out.size) links.set(file.path, out);
  }
  const n = files.length || 1;
  let rank = new Map(files.map((file) => [file.path, 1 / n]));
  for (let round = 0; round < rounds; round++) {
    const next = new Map(files.map((file) => [file.path, 0.15 / n]));
    let dangling = 0;
    for (const file of files) {
      const out = links.get(file.path);
      const mine = rank.get(file.path)!;
      if (!out) { dangling += mine; continue; }
      const total = [...out.values()].reduce((sum, weight) => sum + weight, 0);
      for (const [owner, weight] of out) next.set(owner, next.get(owner)! + 0.85 * mine * weight / total);
    }
    for (const file of files) next.set(file.path, next.get(file.path)! + 0.85 * dangling / n);
    rank = next;
  }
  // A file nobody uses keeps only the base share; report it as 0 so ties fall back to the caller's order.
  const base = Math.min(...rank.values());
  return new Map([...rank].map(([path, score]) => [path, links.size ? score - base : 0]));
}
