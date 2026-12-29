/**
 * A project's own rules for its code, kept in the project as ast-grep writes them (MIT; the file form is theirs, the reading and
 * matching are Xroga's), so rules a team already has work here and what is written here runs in their own checks too. A file is a rule
 * file by what it says (id, language, rule), wherever it lies. What a build writes is held to them at once: an error is repaired, a
 * warning is told. Code that broke a rule before is left to the person.
 */
import { parseAllDocuments } from 'yaml';
import { canRewrite, rewrite } from './structuralRewrite.js';

interface ProjectRule { id: string; severity: 'error' | 'warning'; message: string; fix?: string; ends: RegExp; files?: RegExp[]; ignores?: RegExp[]; patterns: Array<{ search: string; only: string[] }> }
const ENDS: Record<string, string> = {
  js: '[cm]?jsx?', javascript: '[cm]?jsx?', jsx: '[cm]?jsx?', ts: '[cm]?ts|vue|svelte', typescript: '[cm]?ts|vue|svelte', tsx: 'tsx|jsx', py: 'py', python: 'py', go: 'go', golang: 'go', rs: 'rs', rust: 'rs', java: 'java', kt: 'kts?', kotlin: 'kts?',
  cs: 'cs', csharp: 'cs', c: 'c|h', cpp: 'cc|cpp|hpp|h', 'c++': 'cc|cpp|hpp|h', swift: 'swift', rb: 'rb', ruby: 'rb', php: 'php', scala: 'scala', css: 'css|scss|less', bash: 'sh', yaml: 'ya?ml', sql: 'sql',
};
type Json = Record<string, unknown>;
const object = (value: unknown): Json | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Json : undefined);
/** A path pattern: * within a folder, ** across folders, {a,b} for a choice. */
function glob(text: string): RegExp {
  const body = text.replace(/^\.\//, '').replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*\*\/|\*\*|\*|\?|\{([^{}]*)\}/g, (sign, choice?: string) => (sign === '**/' ? '(?:.*/)?' : sign === '**' ? '.*' : sign === '*' ? '[^/]*' : sign === '?' ? '[^/]' : `(?:${choice!.split(',').join('|')})`));
  return new RegExp(`^${body}$`);
}
/** `$$$` alone stands for anything, as in ast-grep. */
const shape = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().replace(/\$\$\$(?![A-Z_])/g, '$$$$$$_') : undefined);

/** One rule object as patterns with conditions, or what of it is not understood here. */
function patternsOf(rule: Json, only: readonly string[] = []): Array<{ search: string; only: string[] }> | string {
  const conditions = [...only];
  let search: string | undefined, choices: unknown[] | undefined;
  const around = (kind: 'inside' | 'has', value: unknown, not: boolean): string | undefined => {
    const inner = object(value), text = shape(inner?.pattern), other = Object.keys(inner ?? {}).find((key) => key !== 'pattern' && key !== 'stopBy');
    if (!text || other) return `${kind} with ${other ?? 'no pattern'}`;
    conditions.push(`${not ? 'not ' : ''}${kind}: ${text}`);
    return undefined;
  };
  for (const [key, value] of Object.entries(rule)) {
    let problem: string | undefined;
    if (key === 'pattern') { search = shape(value); if (!search) problem = 'a pattern with a context'; }
    else if (key === 'any' && Array.isArray(value)) choices = value;
    else if (key === 'inside' || key === 'has') problem = around(key, value, false);
    else if (key === 'not') { const inner = object(value), kind = inner && Object.keys(inner).length === 1 ? Object.keys(inner)[0]! : ''; problem = kind === 'inside' || kind === 'has' ? around(kind, inner![kind], true) : 'not'; }
    else if (key === 'all' && Array.isArray(value)) {
      const merged: Json = {};
      for (const one of value) for (const [name, body] of Object.entries(object(one) ?? {})) { if (name in merged) problem = `all with ${name} twice`; merged[name] = body; }
      if (!problem) { const inner = patternsOf(merged, conditions); if (typeof inner === 'string') problem = inner; else if (Object.keys(rule).length === 1) return inner; else problem = 'all beside other keys'; }
    } else problem = key;
    if (problem) return problem;
  }
  if (choices) {
    if (search) return 'any beside a pattern';
    const all = choices.map((one) => patternsOf(object(one) ?? {}, conditions)), wrong = all.find((one) => typeof one === 'string');
    return wrong !== undefined ? wrong as string : (all as Array<Array<{ search: string; only: string[] }>>).flat();
  }
  return search ? [{ search, only: conditions }] : 'no pattern';
}

/** Whether a file holds rules, so that it is always among the files a step works with. */
export const isRuleFile = (path: string, text: string): boolean => /\.ya?ml$/i.test(path) && text.length <= 60_000 && /^id:/m.test(text) && /^rule:/m.test(text) && /^language:/m.test(text);

/** The rules among a project's files, and for each that cannot be checked here why, so that none is passed over in silence. */
export function readProjectRules(files: Readonly<Record<string, string>>): { rules: ProjectRule[]; unread: string[] } {
  const rules: ProjectRule[] = [], unread: string[] = [];
  for (const [path, text] of Object.entries(files)) {
    if (!isRuleFile(path, text)) continue;
    let documents: unknown[];
    try { documents = parseAllDocuments(text).map((one) => { if ('errors' in one && one.errors.length) throw one.errors[0]!; return 'toJS' in one ? one.toJS({ maxAliasCount: 20 }) : undefined; }); } catch { unread.push(`${path} is not valid YAML`); continue; }
    for (const document of documents.slice(0, 100)) {
      const one = object(document), body = object(one?.rule), id = typeof one?.id === 'string' ? one.id.slice(0, 80) : '';
      if (!one || !id || !body || one.severity === 'off') continue;
      const ends = ENDS[String(one.language ?? '').toLowerCase()], beside = ['constraints', 'utils', 'transform'].find((key) => one[key] !== undefined), patterns = patternsOf(body);
      if (!ends || beside || typeof patterns === 'string') { unread.push(`${id} uses ${!ends ? `the language ${String(one.language).slice(0, 30)}` : beside ?? patterns}`); continue; }
      const paths = (value: unknown) => (Array.isArray(value) && value.length ? value.filter((item): item is string => typeof item === 'string').map((item) => glob(item.slice(0, 200))) : undefined);
      const fix = typeof one.fix === 'string' ? one.fix.trim().slice(0, 300) : undefined;
      rules.push({ id, severity: one.severity === 'error' ? 'error' : 'warning', message: String(one.message ?? one.note ?? '').trim().slice(0, 300), ...(fix !== undefined ? { fix } : {}), ends: new RegExp(`\\.(?:${ends})$`, 'i'), files: paths(one.files), ignores: paths(one.ignores), patterns });
    }
  }
  return { rules: rules.slice(0, 200), unread };
}

/** The lines where a rule is broken. A line under or beside `ast-grep-ignore` is let be, as the tool itself does. */
function broken(rule: ProjectRule, path: string, content: string): { lines: number[]; problem?: string } {
  const lines = new Set<number>(), rows = content.split('\n');
  for (const { search, only } of rule.patterns) {
    const done = rewrite(content, path, { search, replace: '', ...(only.length ? { only } : {}) }, (start) => {
      const line = content.slice(0, start).split('\n').length;
      if (![rows[line - 1], rows[line - 2]].some((row) => { const says = /ast-grep-ignore(?::\s*([\w\s,-]+))?/.exec(row ?? ''); return says && (!says[1] || says[1].split(',').some((id) => id.trim().split(/\s/)[0] === rule.id)); })) lines.add(line);
    });
    if ('problem' in done) return { lines: [], problem: done.problem };
  }
  return { lines: [...lines].sort((a, b) => a - b) };
}

/** What the files just written break of the project's own rules, and did not break before. */
export function brokenRules(before: Readonly<Record<string, string>>, written: Readonly<Record<string, string>>): { errors: string[]; warnings: string[] } {
  const { rules, unread } = readProjectRules({ ...before, ...written });
  const errors: string[] = [], warnings: string[] = [], refused = new Set<string>();
  for (const rule of rules) for (const [path, content] of Object.entries(written)) {
    if (!rule.ends.test(path) || !canRewrite(path) || content.length > 400_000 || (rule.files && !rule.files.some((one) => one.test(path))) || rule.ignores?.some((one) => one.test(path))) continue;
    const now = broken(rule, path, content);
    if (now.problem) { refused.add(`${rule.id}: ${now.problem}`); continue; }
    if (!now.lines.length || now.lines.length <= (before[path] === undefined ? 0 : broken(rule, path, before[path]!).lines.length)) continue;
    const said = `${path} line ${now.lines.slice(0, 5).join(', ')}${now.lines.length > 5 ? ` and ${now.lines.length - 5} more` : ''} breaks the project’s own rule ${rule.id}${rule.message ? `: ${rule.message}` : ''}${rule.fix ? ` (its fix: ${rule.fix})` : ''}`;
    (rule.severity === 'error' ? errors : warnings).push(said);
  }
  // A rule file written now that cannot be checked is told once, when it is written.
  if (Object.keys(written).some((path) => /\.ya?ml$/i.test(path))) for (const one of unread) warnings.push(`Not checked here, only by ast-grep itself: ${one}`);
  for (const one of refused) warnings.push(`Not checked here, only by ast-grep itself: ${one}`);
  return { errors: errors.slice(0, 12), warnings: warnings.slice(0, 8) };
}
