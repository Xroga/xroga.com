/**
 * Names other files can use that a change took away. What was deleted safely in the files the model saw may still be used
 * by a file it never saw, which is then found and said (the idea of Serena's safe delete; the code is Xroga's).
 */
import type { BuildFiles } from './loop';

/** `*` stands for the whole file: it was deleted, so anything that still imports it is broken. */
export interface RemovedName { path: string; name: string }
const NAME = '[A-Za-z_$][\\w$]*';
const DECLARED = new RegExp(`^[ \\t]*export\\s+(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:function\\s*\\*?|class|const|let|var|type|interface|enum|namespace)\\s+(${NAME})`, 'gm');

/** Undefined when what the file offers cannot be told, because it passes on everything of another file. */
function offered(path: string, body: string): Set<string> | undefined {
  if (path.endsWith('.py')) return new Set(Array.from(body.matchAll(/^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)|^([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)|^(?:from\s+\S+\s+)?import\s+([^\n(]+)/gm), (match) => (match[3] ? match[3].split(',').map((item) => item.trim().split(/\s+/).at(-1)!) : [match[1] ?? match[2]!])).flat());
  if (/^[ \t]*export\s*\*\s*from/m.test(body)) return;
  const names = new Set(Array.from(body.matchAll(DECLARED), (match) => match[1]!));
  for (const [, list] of body.matchAll(/^[ \t]*export\s+(?:type\s+)?\{([^}]*)\}/gm)) for (const item of list!.split(',')) { const name = item.trim().split(/\s+/).at(-1); if (name) names.add(name); }
  for (const [, list] of body.matchAll(/^[ \t]*export\s+(?:const|let|var)\s+\{([^}]*)\}/gm)) for (const item of list!.split(',')) { const name = item.trim().split(/\s*[:=]\s*/).at(-1); if (name) names.add(name); }
  return names;
}

export function removedNames(files: BuildFiles, base: BuildFiles = {}, removed: readonly string[] = []): RemovedName[] {
  const deleted = removed.filter((path) => files[path] === undefined && base[path] !== undefined && /\.(?:[cm]?[jt]sx?|vue|svelte|css|scss|py)$/i.test(path)).map((path) => ({ path, name: '*' }));
  return [...deleted, ...Object.entries(base).flatMap(([path, before]) => {
    const now = files[path];
    if (now === undefined || now === before || !/\.(?:[cm]?[jt]sx?|py)$/i.test(path)) return [];
    const had = offered(path, before), has = offered(path, now);
    return had && has ? [...had].filter((name) => !has.has(name)).map((name) => ({ path, name })) : [];
  })].slice(0, 50);
}
