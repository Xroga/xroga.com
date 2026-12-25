import type { BuildFiles } from './loop';

/**
 * Modules of a plain site. The sealed frame has no server, so `import { a } from './tools.js'` finds nothing there. Each
 * project file a module needs is written into the page before it, as a module of its own that hands over what it exports.
 * Every line keeps its number, so an error still names the right place.
 */
const SHELF = 'window.__xrogaSite';
const IMPORT = /^([ \t]*)import\s*(?:([\w$*\s{},]+?)\s*from\s*)?(["'])(\.{0,2}\/[^"'\n]+)\3[ \t]*;?/gm;
const AGAIN = /^([ \t]*)export\s*(\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(["'])(\.{0,2}\/[^"'\n]+)\3[ \t]*;?/gm;
const LATER = /\bimport\(\s*(["'])(\.{0,2}\/[^"'\n]+)\1\s*\)/g;
const lines = (text: string) => '\n'.repeat(text.split('\n').length - 1);
const pairs = (list: string) => list.replace(/[{}]/g, '').split(',').map((one) => one.trim()).filter(Boolean).map((one) => { const [name, as] = one.split(/\s+as\s+/); return [name!, as ?? name!] as const; });
const shelf = (file: string) => `${SHELF}[${JSON.stringify(file)}]`;

/** One file with its imports taken from the shelf, and its exports put there when others need them. */
function written(code: string, find: (address: string) => string | undefined, own?: string): string {
  const gives: string[] = [];
  let text = code.replace(AGAIN, (all, space: string, what: string, _quote, address: string) => {
    const from = find(address);
    if (!from) return all;
    if (what === '*') gives.push(`...${shelf(from)}`);
    else if (what[0] === '*') gives.push(`${what.replace(/^\*\s*as\s+/, '')}: ${shelf(from)}`);
    else for (const [name, as] of pairs(what)) gives.push(`${as}: ${shelf(from)}.${name}`);
    return space + lines(all);
  }).replace(IMPORT, (all, space: string, what: string | undefined, _quote, address: string) => {
    const from = find(address);
    if (!from) return all;
    if (!what) return space + lines(all);
    const named = /\{([^}]*)\}/.exec(what)?.[1], rest = what.replace(/\{[^}]*\}/, '').split(',').map((one) => one.trim()).filter(Boolean);
    const takes = rest.map((one) => (one[0] === '*' ? `const ${one.replace(/^\*\s*as\s+/, '')} = ${shelf(from)};` : `const { default: ${one} } = ${shelf(from)};`));
    if (named?.trim()) takes.push(`const { ${pairs(named).map(([name, as]) => (name === as ? name : `${name}: ${as}`)).join(', ')} } = ${shelf(from)};`);
    return space + takes.join(' ') + lines(all);
  }).replace(LATER, (all, _quote, address: string) => { const from = find(address); return from ? `Promise.resolve(${shelf(from)})` : all; });
  if (own === undefined) return text;
  const give = (name: string, value = name) => gives.push(`get ${name}() { return ${value}; }`);
  text = text.replace(/^([ \t]*)export\s+default\s+(?=(?:async\s+)?(?:function\b\s*\*?|class\b)\s*([\w$]+)?)/gm, (_all, space: string, name?: string) => { if (name && name !== 'extends') { give('default', name); return space; } give('default', '__default'); return `${space}const __default = `; })
    .replace(/^([ \t]*)export\s+default\s+/gm, (_all, space: string) => { give('default', '__default'); return `${space}const __default = `; })
    .replace(/^([ \t]*)export\s+((?:async\s+)?function\s*\*?\s*|class\s+)([\w$]+)/gm, (_all, space: string, kind: string, name: string) => { give(name); return space + kind + name; })
    .replace(/^([ \t]*)export\s+(const|let|var)\s+(\{[^}]*\}|\[[^\]]*\]|[\w$]+)/gm, (_all, space: string, kind: string, names: string) => { for (const name of names.replace(/[{}[\]]/g, '').split(',')) { const bound = name.split(':').at(-1)!.split('=')[0]!.replace('...', '').trim(); if (bound) give(bound); } return `${space}${kind} ${names}`; })
    .replace(/^([ \t]*)export\s*(\{[^}]*\})[ \t]*;?/gm, (all, space: string, list: string) => { for (const [name, as] of pairs(list)) give(as, name); return space + lines(all); });
  return `${text}\n;(${SHELF} ??= {})[${JSON.stringify(own)}] = { ${gives.join(', ')} };`;
}

/** The module with the project files it needs before it, each once; undefined when it needs none, or they need each other in a circle. */
export function siteModules(code: string, name: string, files: BuildFiles, placed: Set<string>): { before: Array<{ name: string; code: string }>; code: string } | undefined {
  const near = (from: string) => (address: string) => { try { const file = decodeURIComponent(new URL(address, 'http://site/' + from).pathname.slice(1)); return files[file] !== undefined && /\.m?js$/i.test(file) ? file : undefined; } catch { return undefined; } };
  const needs = (text: string, from: string) => [...new Set([...text.matchAll(AGAIN), ...text.matchAll(IMPORT)].map((found) => found[4]!).concat([...text.matchAll(LATER)].map((found) => found[2]!)).flatMap((address) => near(from)(address) ?? []))];
  const first = needs(code, name);
  if (!first.length) return;
  const order: string[] = [], open = new Set<string>();
  const visit = (file: string): boolean => {
    if (placed.has(file) || order.includes(file)) return true;
    if (open.has(file)) return false;
    open.add(file);
    if (!needs(files[file]!, file).every(visit)) return false;
    open.delete(file); order.push(file);
    return true;
  };
  if (!first.every(visit)) return;
  for (const file of order) placed.add(file);
  return { before: order.map((file) => ({ name: file, code: written(files[file]!, near(file), file) })), code: written(code, near(name)) };
}
