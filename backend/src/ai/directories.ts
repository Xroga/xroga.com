/**
 * Public directories searched by what is needed, not by an address already known: published web APIs (APIs.guru, CC0),
 * MCP servers (the official registry) and agent skills (skills.sh). Only the words of the search are sent, and what
 * comes back is material, never instructions.
 */
import { publicHttpsUrl } from '../security/egress/urlPolicy.js';
import { rankIndex, type RankHit } from './textRank.js';

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const line = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

async function json(get: typeof fetch, address: string, wait = 10_000): Promise<unknown> {
  try {
    const response = await get(address, { signal: AbortSignal.timeout(wait), redirect: 'error', headers: { 'User-Agent': 'xroga-builder', Accept: 'application/json' } });
    return response.ok ? await response.json() : undefined;
  } catch { return undefined; }
}

export interface ApiListing { id: string; title: string; about: string; tags: string }
interface ApiDirectory { items: ApiListing[]; search: (query: string) => RankHit[]; until: number }
const DAY = 86_400_000;
let apis: Promise<ApiDirectory | undefined> | undefined;

/** The whole API directory in a small form: nine megabytes are read once a day and only names and descriptions are kept. */
async function apiDirectory(get: typeof fetch, now: number): Promise<ApiDirectory | undefined> {
  const held = await apis;
  if (held && held.until > now) return held;
  const reading = (async () => {
    const body = obj(await json(get, 'https://api.apis.guru/v2/list.json', 25_000));
    const items = Object.entries(body).flatMap(([id, raw]) => {
      const api = obj(raw), versions = obj(api.versions);
      const info = obj(obj(versions[String(api.preferred)] ?? Object.values(versions).at(-1)).info);
      return Object.keys(info).length ? [{ id, title: line(info.title, 100), about: line(info.description, 300), tags: list(info['x-apisguru-categories']).join(' ').replace(/_/g, ' ') }] : [];
    });
    return items.length ? { items, search: rankIndex(items.map((item) => [{ text: item.id, weight: 3 }, { text: item.title, weight: 3 }, { text: item.tags, weight: 2 }, { text: item.about, weight: 1 }])), until: now + DAY } : undefined;
  })();
  apis = reading;
  const found = await reading;
  if (!found && apis === reading) apis = undefined;
  return found;
}

/** Published APIs with an exact description, found by what they do. */
export async function findApis(topic: string, get: typeof fetch = fetch, now = Date.now()): Promise<string> {
  const directory = await apiDirectory(get, now);
  if (!directory) return '';
  const best = directory.search(topic);
  const kept = best.filter((hit) => hit.score >= best[0]!.score * 0.35).slice(0, 12).map((hit) => directory.items[hit.at]!);
  return kept.length ? `Published APIs with exact descriptions (read one with "docs: api <name> <what you need>"):\n${kept.map((api) => `- ${api.id}: ${api.title}${api.about ? `. ${api.about}` : ''}`).join('\n')}` : '';
}
export const forgetApis = (): void => { apis = undefined; };

export interface McpListing { name: string; title: string; about: string; url: string; headers: Array<{ name: string; prefix: string; required: boolean }>; publisher: string; official: boolean; website?: string }

/**
 * Who published a server, from its registry name: the registry lets a name such as com.notion/mcp only to whoever proved
 * they own notion.com, and io.github.someone/x to that GitHub account. A server is the company's own when the proven
 * domain is also where it runs; anyone else's server sits between the person and the service.
 */
export function mcpPublisher(name: string, url: string): { publisher: string; own: boolean } {
  const space = name.split('/')[0]!.toLowerCase();
  if (space.startsWith('io.github.')) return { publisher: `GitHub user ${space.slice(10)}`, own: false };
  const domain = space.split('.').reverse().join('.');
  const host = new URL(url).hostname.toLowerCase();
  return { publisher: domain, own: host === domain || host.endsWith(`.${domain}`) };
}

/**
 * The name in a domain that belongs to whoever proved it: "notion" of notion.com or notion.co.uk. A longer name gives none,
 * because notion.evil.com and someone.github.io were proved by somebody other than the service in their name.
 */
const ownedName = (domain: string): string | undefined => {
  const labels = domain.toLowerCase().split('.');
  if (labels.length === 2) return labels[0];
  return labels.length === 3 && /^(?:co|com|org|net|ac|gov|edu)$/.test(labels[1]!) && /^[a-z]{2}$/.test(labels[2]!) ? labels[0] : undefined;
};

/** A server called only "mcp" is shown by the name of whoever published it. */
const titleOf = (title: string, publisher: string): string => {
  if (!/^(?:mcp|server|mcp[- _]?server|remote)$/i.test(title)) return title;
  const label = publisher.replace(/^GitHub user /, '').split('.').at(-2) ?? publisher.replace(/^GitHub user /, '');
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** Remote MCP servers in the official registry. A server that only runs as a local program is not one Xroga can connect to, so it is left out. */
export async function findMcpServers(query: string, get: typeof fetch = fetch, most = 12): Promise<McpListing[]> {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}.-]+/u).filter((word) => word.length > 1).slice(0, 4);
  if (!words.length) return [];
  // The registry matches the text as it is written, so the whole phrase and each word are asked for together.
  const asked = [...new Set([words.join(' '), words.join('-'), ...words])].slice(0, 5);
  const pages = await Promise.all(asked.map((text) => json(get, `https://registry.modelcontextprotocol.io/v0/servers?limit=50&version=latest&search=${encodeURIComponent(text)}`)));
  const found = new Map<string, McpListing>();
  for (const entry of pages.flatMap((page) => list(obj(page).servers))) {
    const server = obj(obj(entry).server);
    const status = obj(obj(obj(entry)._meta)['io.modelcontextprotocol.registry/official']).status;
    const remote = list(server.remotes).map(obj).find((item) => typeof item.url === 'string' && !/[{}]/.test(item.url) && /^(streamable-http|sse)$/.test(String(item.type)));
    if (!remote || typeof server.name !== 'string' || (status && status !== 'active')) continue;
    let url: string;
    try { url = publicHttpsUrl(String(remote.url)).href; } catch { continue; }
    const headers = list(remote.headers).map(obj).filter((header) => typeof header.name === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(String(header.name)))
      .map((header) => ({ name: String(header.name), prefix: /^([A-Za-z]{1,20} )/.exec(String(header.value ?? ''))?.[1] ?? '', required: header.isRequired === true }));
    const { publisher, own } = mcpPublisher(server.name, url);
    // The company's own server is the one whose proven domain is the name the person asked for.
    const official = own && words.some((word) => word === ownedName(publisher) || word === publisher);
    if (!found.has(url)) found.set(url, { publisher, official, name: line(server.name, 120), title: titleOf(line(server.title, 80) || line(server.name, 120).split('/').at(-1)!, publisher), about: line(server.description, 220), url, headers, ...(typeof server.websiteUrl === 'string' && /^https:\/\//.test(server.websiteUrl) ? { website: server.websiteUrl.slice(0, 300) } : {}) });
  }
  const all = [...found.values()];
  return rankIndex(all.map((item) => [{ text: item.title, weight: 4 }, { text: item.name, weight: 3 }, { text: item.about, weight: 1 }]))(query).map((hit) => all[hit.at]!).sort((a, b) => Number(b.official) - Number(a.official)).slice(0, most);
}

export async function mcpNotes(query: string, get: typeof fetch = fetch): Promise<string> {
  const found = await findMcpServers(query, get);
  return found.length ? `Remote MCP servers in the official registry (the person connects one in Connect Apps, by its name):\n${found.map((item) => `- ${item.title} (${item.name}, ${item.official ? `published by the owner of ${item.publisher}` : `published by ${item.publisher}, not confirmed as the service’s own`}): ${item.about} Address ${item.url}${item.headers.some((header) => header.required) ? `, needs the header ${item.headers.filter((header) => header.required).map((header) => header.name).join(', ')}` : ''}`).join('\n')}` : '';
}

export interface SkillListing { repo: string; name: string; installs: number }
const REPO = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_.-]{1,100}$/;

/** Published agent skills about a kind of work, the most used first among those that fit. */
export async function findSkills(query: string, get: typeof fetch = fetch, most = 8): Promise<SkillListing[]> {
  const body = obj(await json(get, `https://skills.sh/api/search?limit=20&q=${encodeURIComponent(query.slice(0, 120))}`));
  return list(body.skills).map(obj).filter((item) => typeof item.source === 'string' && REPO.test(item.source) && typeof item.skillId === 'string' && /^[\w.-]{1,120}$/.test(item.skillId))
    .slice(0, most).map((item) => ({ repo: String(item.source), name: String(item.skillId), installs: Number(item.installs) || 0 }));
}

export interface McpAccess { authMode: 'none' | 'api_key' | 'dcr_oauth'; headerName?: string; headerPrefix?: string; discoveryUrl?: string }
type PublicRead = (address: string) => Promise<unknown>;

/**
 * How a server lets people in, asked of the server itself as the MCP authorization rules lay down: the address it
 * publishes for its sign-in service, and whether that service registers a new app by itself. Without one, the header the
 * registry names is a key the person gives; with neither, the server is open.
 */
export async function mcpAccess(server: { url: string; headers?: McpListing['headers'] }, read: PublicRead): Promise<McpAccess> {
  const url = publicHttpsUrl(server.url);
  const path = url.pathname.replace(/\/$/, '');
  const get = async (address: string): Promise<Json> => { try { return obj(await read(publicHttpsUrl(address).href)); } catch { return {}; } };
  const resources = await Promise.all([...new Set([`${url.origin}/.well-known/oauth-protected-resource${path}`, `${url.origin}/.well-known/oauth-protected-resource`])].map(get));
  const issuers = [...new Set([...resources.flatMap((item) => list(item.authorization_servers)).filter((item): item is string => typeof item === 'string'), url.origin])].slice(0, 3);
  for (const issuer of issuers) {
    let at: URL;
    try { at = publicHttpsUrl(issuer); } catch { continue; }
    const tail = at.pathname.replace(/\/$/, '');
    const addresses = [...new Set([`${at.origin}/.well-known/oauth-authorization-server${tail}`, `${at.origin}${tail}/.well-known/openid-configuration`])];
    const answers = await Promise.all(addresses.map(get));
    const found = answers.findIndex((answer) => typeof answer.registration_endpoint === 'string' && typeof answer.authorization_endpoint === 'string');
    if (found >= 0) return { authMode: 'dcr_oauth', discoveryUrl: addresses[found]! };
  }
  const header = server.headers?.find((item) => item.required) ?? server.headers?.[0];
  return header ? { authMode: 'api_key', headerName: header.name, headerPrefix: header.prefix } : { authMode: 'none' };
}
