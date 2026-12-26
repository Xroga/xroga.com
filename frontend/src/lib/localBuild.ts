/**
 * A build made without a repository still belongs to the reader: its files open in the workspace, preview in their
 * browser and download from there. Nothing is run or stored on our side for this.
 */
import type { EngineeringArtifact } from './engineeringArtifact';
import { sitePage } from './browserBuilder/browserCheck';

export interface LocalFile { path: string; content: string }
export interface LocalBuild { projectName: string | null; verified: boolean; files: LocalFile[] }

export function localBuild(artifact: EngineeringArtifact): LocalBuild | null {
  if (artifact.repository?.owner && artifact.repository.repo) return null;
  const nested = artifact.softwareProject?.workspace?.files;
  const source: unknown[] = Array.isArray(nested) && nested.length ? nested
    : artifact.projectFilesMode === 'snapshot' ? artifact.projectFiles ?? [] : [];
  const files = source.flatMap(file => {
    const { path, content } = (file ?? {}) as Partial<LocalFile>;
    return typeof path === 'string' && path && typeof content === 'string' ? [{ path, content }] : [];
  });
  const name = (artifact as { projectName?: unknown }).projectName;
  return files.length ? { projectName: typeof name === 'string' && name.trim() ? name.trim() : null, verified: artifact.verified === true, files } : null;
}

const clean = (path: string) => path.replace(/\\/g, '/').split('/').reduce<string[]>((parts, part) => {
  if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  return parts;
}, []).join('/');

/** The project file a page points to; undefined for an address outside the project. */
function local(page: string, address: string): string | undefined {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(address)) return undefined;
  const path = address.split(/[?#]/)[0]!;
  return clean(path.startsWith('/') ? path : page.slice(0, page.lastIndexOf('/') + 1) + path);
}

const attribute = (tag: string, name: string) => new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag)?.slice(1).find(value => value !== undefined);

/** The page a reader opens first: an extension's own popup, else the home page, else any page. */
function firstPage(files: ReadonlyMap<string, string>): string | undefined {
  const pages = [...files.keys()].filter(path => /\.html?$/i.test(path)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const [path, content] of files) {
    if (!/(?:^|\/)manifest\.json$/.test(path)) continue;
    try {
      const manifest = JSON.parse(content) as { action?: { default_popup?: string }; options_page?: string };
      const named = manifest.action?.default_popup ?? manifest.options_page;
      const found = typeof named === 'string' ? local(path, named) : undefined;
      if (found && files.has(found)) return found;
    } catch { /* A manifest that cannot be read names no page. */ }
  }
  return pages.find(path => /(?:^|\/)index\.html?$/i.test(path)) ?? pages[0];
}

/** Code that loads another of the project's own files as a module. */
const OWN_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]\.{0,2}\/(?!\/)/;

/**
 * One self-contained page from plain project files, or '' when the project needs a build step to be seen, so a blank
 * or broken frame is never offered as a preview.
 */
export function staticPreview(project: readonly LocalFile[]): string {
  const files = new Map(project.map(file => [clean(file.path), file.content]));
  const page = firstPage(files);
  if (!page) return '';
  let needsBuild = false, modular = false;
  const atEnd: string[] = [];
  let document = files.get(page)!.replace(/<link\b[^>]*>/gi, tag => {
    const path = /stylesheet/i.test(attribute(tag, 'rel') ?? '') ? local(page, attribute(tag, 'href') ?? '') : undefined;
    const css = path === undefined ? undefined : files.get(path);
    return css === undefined ? tag : '<style>' + css.replace(/<\/style/gi, '<\\/style') + '</style>';
  }).replace(/<script\b[^>]*>\s*<\/script>/gi, tag => {
    const address = attribute(tag, 'src');
    const path = address ? local(page, address) : undefined;
    if (path === undefined) return tag;
    const code = files.get(path);
    const isModule = /^module$/i.test(attribute(tag, 'type') ?? '');
    if (code === undefined || /\.(?:tsx?|jsx|vue|svelte)$/i.test(path)) { needsBuild = true; return ''; }
    if (OWN_IMPORT.test(code)) modular = true;
    const script = (isModule ? '<script type="module">' : '<script>') + code.replace(/<\/script/gi, '<\\/script') + '</script>';
    // An inline script cannot be deferred, so a deferred one is placed after the page it expects to find.
    if (!isModule && /\sdefer\b/i.test(tag)) { atEnd.push(script); return ''; }
    return script;
  });
  if (needsBuild) return '';
  // Files that import each other need the chat preview's import map: a bare page could not load them.
  if (modular || [...document.matchAll(/<script\b[^>]*type\s*=\s*["']?module[^>]*>([\s\S]*?)<\/script>/gi)].some(match => OWN_IMPORT.test(match[1]!))) return sitePage(Object.fromEntries(files), page) ?? '';
  if (atEnd.length) {
    const end = document.toLowerCase().lastIndexOf('</body>');
    document = end < 0 ? document + atEnd.join('') : document.slice(0, end) + atEnd.join('') + document.slice(end);
  }
  return document;
}
