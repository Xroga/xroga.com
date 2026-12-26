/**
 * Reads the setup text a service gives for its MCP server, as people copy it: a JSON config (`mcpServers` or `servers`),
 * a command such as `claude mcp add --transport http name https://...`, or an address with words around it. Only the
 * address, the name and how it is signed in to are taken; a key inside the text is never kept.
 */
export interface McpSetup {
  servers: Array<{ name: string; url: string; headerName?: string; headerPrefix?: string }>;
  /** Servers that are a program on a computer, which have no address to connect to. */
  programs: string[];
  /** The text held a key or token, which was left out. */
  hadKey: boolean;
}

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const SIGN_IN = /^(?:authorization|(?:x-)?[\w-]*(?:api-?key|token|secret)[\w-]*)$/i;

/** The header that carries the key, and the word before the key. The key itself is dropped. */
function signIn(headers: Array<[string, unknown]>): { headerName?: string; headerPrefix?: string } {
  const found = headers.find(([name]) => SIGN_IN.test(name));
  if (!found) return {};
  const word = /^([A-Za-z]+)\s+\S/.exec(String(found[1]).trim())?.[1];
  return { headerName: found[0], headerPrefix: word ? `${word} ` : '' };
}

/** An address without the parts that can hold a key; undefined when it is not a public https address. */
function address(value: unknown): { url: string; hadKey: boolean } | undefined {
  let url: URL;
  try { url = new URL(String(value).trim()); } catch { return undefined; }
  if (url.protocol !== 'https:') return undefined;
  const secret = [...url.searchParams.keys()].filter(key => /key|token|secret|auth/i.test(key));
  const hadKey = Boolean(url.username || url.password || secret.length);
  secret.forEach(key => url.searchParams.delete(key));
  url.username = ''; url.password = ''; url.hash = '';
  return { url: url.href, hadKey };
}

export function readMcpSetup(text: string): McpSetup | undefined {
  const setup: McpSetup = { servers: [], programs: [], hadKey: false };
  const add = (name: string, value: unknown, headers: Array<[string, unknown]>) => {
    const found = address(value);
    if (!found) return false;
    const header = signIn(headers);
    setup.hadKey ||= found.hadKey || header.headerName !== undefined;
    setup.servers.push({ name: name || new URL(found.url).hostname.replace(/^(?:mcp|api|www)\./, ''), url: found.url, ...header });
    return true;
  };
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from >= 0 && to > from) {
    let data: unknown;
    try { data = JSON.parse(text.slice(from, to + 1).replace(/,\s*([}\]])/g, '$1')); } catch { data = undefined; }
    if (object(data)) {
      const list = object(data.mcpServers) ? data.mcpServers : object(data.servers) ? data.servers : 'url' in data || 'command' in data ? { [String(data.name ?? '')]: data } : data;
      for (const [name, entry] of Object.entries(list)) {
        if (!object(entry)) continue;
        // Some clients reach an address through a small program (npx mcp-remote https://...): the address is what counts.
        const remote = Array.isArray(entry.args) ? entry.args.find(part => /^https:\/\//i.test(String(part))) : undefined;
        if (!add(name, entry.url ?? entry.serverUrl ?? remote, object(entry.headers) ? Object.entries(entry.headers) : []) && entry.command) setup.programs.push(name);
      }
      return setup.servers.length || setup.programs.length ? setup : undefined;
    }
  }
  const url = /https:\/\/[^\s"'<>`]+/i.exec(text)?.[0];
  if (!url || text.trim() === url) return undefined;
  const headers = [...text.matchAll(/(?:--header|-H)[\s=]+(["'])([\w-]+):\s*(.*?)\1/g)].map(match => [match[2]!, match[3]!] as [string, string]);
  const name = /\bmcp\s+add\b(.*?)https:/is.exec(text)?.[1]?.replace(/(?:--(?:transport|scope|type)|-[ts])[\s=]+\S+/g, ' ').trim().split(/\s+/).filter(part => part && !part.startsWith('-')).at(-1) ?? '';
  return add(name.replace(/["']/g, ''), url, headers) ? setup : undefined;
}
