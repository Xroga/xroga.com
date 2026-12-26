/**
 * Finds the description of a person's own web API when they gave only its address. A description is asked for at the usual places
 * of that address, and in APIs.guru's public directory (CC0). The directory's list of names is read whole and compared here, so the
 * address itself is told to nobody. A description is used only when it is about this very address.
 */
import { boundedText, guru, GURU, LARGEST_SPEC } from '../../ai/apiSpecs.js';

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const short = (path: string) => path.replace(/\/+$/, '');

export interface FoundDescription { specText: string; baseUrl: string }

/** Where web frameworks and gateways publish the description of an API. */
const PLACES = ['openapi.json', 'openapi.yaml', 'swagger.json', 'swagger/v1/swagger.json', 'v3/api-docs', 'api-docs', 'api/openapi.json', 'docs/openapi.json'];
export const placesOf = (base: URL): URL[] => [...new Set([`${short(base.pathname)}/`, '/'].flatMap(start => PLACES.map(place => base.origin + start + place)))].map(one => new URL(one));

/** The description as it holds for this address, or undefined when it is about another host or another part of it. */
export function fitDescription(spec: unknown, text: string, base: URL, ownPlace: boolean): FoundDescription | undefined {
  if (!isRecord(spec) || !isRecord(spec.paths) || !Object.keys(spec.paths).length || !(spec.swagger === '2.0' || typeof spec.openapi === 'string')) return undefined;
  const servers = spec.swagger === '2.0'
    ? [typeof spec.host === 'string' ? `https://${spec.host}${typeof spec.basePath === 'string' ? spec.basePath : ''}` : typeof spec.basePath === 'string' ? spec.basePath : '/']
    : (Array.isArray(spec.servers) && spec.servers.length ? spec.servers : [{ url: '/' }]).flatMap(server => {
      if (!isRecord(server) || typeof server.url !== 'string') return [];
      const variables = isRecord(server.variables) ? server.variables : {};
      return [server.url.replace(/\{([^}]+)\}/g, (whole, name: string) => { const one = variables[name]; return isRecord(one) && one.default !== undefined ? String(one.default) : whole; })];
    });
  const typed = short(base.pathname);
  for (const server of servers) {
    // Published elsewhere, a description has to name this host itself.
    if (/[{}?#\\]/.test(server) || (!ownPlace && !/^(?:https?:)?\/\//i.test(server))) continue;
    let url: URL;
    try { url = new URL(server, base.origin); } catch { continue; }
    if (url.host !== base.host) continue;
    const path = short(url.pathname);
    if (!typed || path === typed) return { specText: text, baseUrl: base.origin + (typed || path) };
    if (!typed.startsWith(`${path}/`)) continue;
    // The person's address begins further in: the paths below it are kept, written from there.
    const start = typed.slice(path.length);
    const paths = Object.entries(spec.paths).flatMap(([name, value]) => (name.startsWith(`${start}/`) ? [[name.slice(start.length), value] as const] : []));
    if (paths.length) return { specText: JSON.stringify({ ...spec, paths: Object.fromEntries(paths) }), baseUrl: base.origin + typed };
  }
  return undefined;
}

/** The description of this address in the public directory. */
export async function fromDirectory(base: URL, read: (text: string) => Promise<unknown>, get: typeof fetch = fetch): Promise<FoundDescription | undefined> {
  const json = async (address: string) => { const answer = await guru(get, address); return answer ? await answer.json().catch(() => undefined) as unknown : undefined; };
  const listed = await json(`${GURU}providers.json`);
  const names = new Set(isRecord(listed) && Array.isArray(listed.data) ? listed.data.filter((one): one is string => typeof one === 'string') : []);
  const labels = base.hostname.split('.');
  const provider = labels.map((_, at) => labels.slice(at).join('.')).find(name => name.includes('.') && names.has(name));
  if (!provider) return undefined;
  const listing = await json(`${GURU}${encodeURIComponent(provider)}.json`);
  const apis = isRecord(listing) && isRecord(listing.apis) ? listing.apis : {};
  // A provider with many services has one description for each; the service is named in the address.
  const words = base.href.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2);
  const near = (id: string) => { const service = id.slice(provider.length + 1).toLowerCase(); return !service ? 1 : service.split(/[^a-z0-9]+/).filter(word => words.includes(word)).length * 2; };
  const wanted = Object.keys(apis).sort((a, b) => near(b) - near(a) || a.length - b.length).slice(0, 4);
  const found = await Promise.all(wanted.map(async id => {
    const entry = apis[id];
    const address = isRecord(entry) && typeof entry.swaggerUrl === 'string' && entry.swaggerUrl.startsWith(`${GURU}specs/`) ? entry.swaggerUrl : '';
    const answer = address ? await guru(get, address) : undefined;
    const text = answer ? await boundedText(answer, LARGEST_SPEC).catch(() => undefined) : undefined;
    return text ? fitDescription(await read(text).catch(() => undefined), text, base, false) : undefined;
  }));
  return found.find(Boolean);
}
