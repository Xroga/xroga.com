import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addServer, checkServerUrl, clearToolLists, describeTool, flattenContent, listServers, runMcp, type McpFetch } from '../mcp-client';

const store: Record<string, unknown> = {};
beforeEach(() => {
  clearToolLists();
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('chrome', {
    storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) } },
  });
});

/** A fake server: JSON answers, or event-stream answers, with a session id after initialize. */
function server(opts: { sse?: boolean; status?: number } = {}) {
  const seen: Array<{ method: string; session: string | null; auth: string | null; creds: unknown; params: unknown }> = [];
  const f: McpFetch = async (_url, init) => {
    const body = JSON.parse(init.body ?? '{}') as { id?: number; method: string; params?: Record<string, unknown> };
    seen.push({ method: body.method, session: init.headers['mcp-session-id'] ?? null, auth: init.headers.authorization ?? null, creds: init.credentials, params: body.params });
    if (opts.status) return { ok: false, status: opts.status, headers: { get: () => null }, text: async () => '' };
    const result =
      body.method === 'initialize' ? { protocolVersion: '2025-06-18', serverInfo: { name: 'Fake' } }
      : body.method === 'tools/list' ? { tools: [{ name: 'read_doc', description: 'Read a document page', inputSchema: { properties: { repo: { type: 'string', description: 'owner/name' } }, required: ['repo'] } }] }
      : body.method === 'tools/call' ? { content: [{ type: 'text', text: `doc of ${(body.params!.arguments as { repo: string }).repo}` }] }
      : {};
    if (body.id === undefined) return { ok: true, status: 202, headers: { get: () => null }, text: async () => '' };
    const msg = JSON.stringify({ jsonrpc: '2.0', id: body.id, result });
    return {
      ok: true,
      status: 200,
      headers: { get: (n: string) => (n === 'content-type' ? (opts.sse ? 'text/event-stream' : 'application/json') : n === 'mcp-session-id' && body.method === 'initialize' ? 'sess-1' : null) },
      text: async () => (opts.sse ? `event: message\ndata: ${msg}\n\n` : msg),
    };
  };
  return { f, seen };
}

describe('server addresses', () => {
  it('accepts https and local http, refuses the rest', () => {
    expect(checkServerUrl('https://mcp.example.com/mcp').ok).toBe(true);
    expect(checkServerUrl('http://localhost:3000/mcp').ok).toBe(true);
    expect(checkServerUrl('http://127.0.0.1:8080/mcp').ok).toBe(true);
    for (const bad of ['http://example.com/mcp', 'ftp://x/y', 'not a url', 'https://user:pw@x.com/mcp', 'https://x.com/mcp?api_key=abc', 'https://x.com/mcp?token=1']) expect(checkServerUrl(bad).ok, bad).toBe(false);
  });
});

describe('mcp tool', () => {
  it('adds, lists, and removes servers', async () => {
    const { f } = server();
    expect((await runMcp({ action: 'add', name: 'Docs', url: 'https://mcp.example.com/mcp' }, f)).isError).toBe(false);
    expect((await runMcp({ action: 'servers' }, f)).text).toContain('- docs: https://mcp.example.com/mcp');
    expect((await runMcp({ action: 'add', name: 'bad name!', url: 'https://x.com/mcp' }, f)).isError).toBe(true);
    expect((await runMcp({ action: 'add', name: 'plain', url: 'http://example.com/mcp' }, f)).isError).toBe(true);
    expect((await runMcp({ action: 'remove', name: 'docs' }, f)).isError).toBe(false);
    expect(await listServers()).toEqual([]);
  });

  it.each([false, true])('lists tools and calls one (event-stream answers: %s), without credentials or keys', async sse => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const { f, seen } = server({ sse });
    const tools = await runMcp({ action: 'tools', server: 'docs' }, f);
    expect(tools.text).toContain('- read_doc(repo*:string (owner/name)): Read a document page');
    const call = await runMcp({ action: 'call', server: 'docs', tool: 'read_doc', arguments: { repo: 'a/b' } }, f);
    expect(call).toEqual({ text: 'doc of a/b', isError: false });
    expect(seen.every(s => s.auth === null && s.creds === 'omit')).toBe(true);
    // the session id from initialize is sent on later requests
    expect(seen.filter(s => s.method === 'tools/list')[0]!.session).toBe('sess-1');
    expect(seen.map(s => s.method)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'initialize', 'notifications/initialized', 'tools/call']);
  });

  it('says plainly what went wrong', async () => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const denied = await runMcp({ action: 'tools', server: 'docs' }, server({ status: 401 }).f);
    expect(denied.isError).toBe(true);
    expect(denied.text).toContain('needs a key, which is not used here');
    expect((await runMcp({ action: 'tools', server: 'nope' }, server().f)).text).toContain('no server is added as "nope"');
    expect((await runMcp({ action: 'call', server: 'docs' }, server().f)).text).toContain('needs the tool name');
    expect((await runMcp({ action: 'bogus' }, server().f)).isError).toBe(true);
  });
});

describe('result text', () => {
  it('flattens content, marks a server error, and names what it cannot show', () => {
    expect(flattenContent({ content: [{ type: 'text', text: 'a' }, { type: 'image', mimeType: 'image/png' }, { type: 'resource', resource: { text: 'r' } }] })).toBe('a\n[image image/png not shown]\nr');
    expect(flattenContent({ isError: true, content: [{ type: 'text', text: 'boom' }] })).toContain('The server reported an error');
    expect(flattenContent({ structuredContent: { a: 1 } })).toBe('{"a":1}');
  });
  it('describes a tool with required parameters marked', () => {
    expect(describeTool({ name: 't', description: 'Does t', inputSchema: { properties: { a: { type: 'string' }, b: { type: 'number', description: 'count' } }, required: ['a'] } })).toBe('- t(a*:string, b:number (count)): Does t');
  });
});
