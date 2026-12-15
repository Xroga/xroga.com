import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addServer, clearToolLists, runMcp, type McpApproval, type McpFetch } from '../mcp-client';

const store: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  clearToolLists();
  vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) } } });
});

function fake(tools: unknown[], fail?: number) {
  const calls: string[] = [];
  const f: McpFetch = async (_u, init) => {
    const body = JSON.parse(init.body ?? '{}') as { id?: number; method: string; params?: { name?: string } };
    calls.push(body.method === 'tools/call' ? `call:${body.params?.name}` : body.method);
    if (fail && body.method === 'tools/call') return { ok: false, status: fail, headers: { get: () => null }, text: async () => '' } as never;
    if (body.id === undefined) return { ok: true, status: 202, headers: { get: () => null }, text: async () => '' } as never;
    const result = body.method === 'tools/list' ? { tools } : body.method === 'tools/call' ? { content: [{ type: 'text', text: 'done' }] } : {};
    return { ok: true, status: 200, headers: { get: (n: string) => (n === 'content-type' ? 'application/json' : null) }, text: async () => JSON.stringify({ jsonrpc: '2.0', id: body.id, result }) } as never;
  };
  return { f, calls };
}

describe('MCP rules from the Workspace', () => {
  it('runs a destructive tool only when the person named it', async () => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const { f, calls } = fake([{ name: 'delete_page', annotations: { destructiveHint: true } }, { name: 'read_page' }]);
    const refused = await runMcp({ action: 'call', server: 'docs', tool: 'delete_page' }, f, { personNamed: () => false });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('delete_page');
    expect(calls).not.toContain('call:delete_page');
    const allowed = await runMcp({ action: 'call', server: 'docs', tool: 'delete_page' }, f, { personNamed: t => t === 'delete_page' });
    expect(allowed.isError).toBe(false);
    expect(calls).toContain('call:delete_page');
    expect((await runMcp({ action: 'call', server: 'docs', tool: 'read_page' }, f, { personNamed: () => false })).isError).toBe(false);
  });

  it('lists the server once for the hint, not on every call', async () => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const { f, calls } = fake([{ name: 'read_page' }]);
    await runMcp({ action: 'call', server: 'docs', tool: 'read_page' }, f, { personNamed: () => false });
    await runMcp({ action: 'call', server: 'docs', tool: 'read_page' }, f, { personNamed: () => false });
    expect(calls.filter(c => c === 'tools/list')).toHaveLength(1);
  });

  it('warns when a server offers very many tools, and says how to narrow', async () => {
    await addServer('big', 'https://mcp.example.com/mcp');
    const { f } = fake(Array.from({ length: 45 }, (_, i) => ({ name: `tool_${i}` })));
    const r = await runMcp({ action: 'tools', server: 'big', query: 'zzzz' }, f);
    expect(r.text).toContain('45 tools');
    expect(r.text).toContain('call tools again with query');
  });

  it('says to call again when the session ended', async () => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const { f } = fake([{ name: 'read_page' }], 404);
    const r = await runMcp({ action: 'call', server: 'docs', tool: 'read_page' }, f);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('call again to reconnect');
  });
});

describe('the person is asked before a server is added or a tool is called', () => {
  it('adds nothing when the person denies, and asks with the address', async () => {
    const asked: unknown[] = [];
    const denied = await runMcp({ action: 'add', name: 'docs', url: 'https://mcp.example.com/mcp' }, fake([]).f, { confirm: async q => (asked.push(q), false) });
    expect(denied.isError).toBe(true);
    expect(asked[0]).toMatchObject({ action: 'add', server: 'docs', url: 'https://mcp.example.com/mcp' });
    expect((await runMcp({ action: 'servers' }, fake([]).f)).text).toContain('No MCP server is added');
    expect((await runMcp({ action: 'add', name: 'docs', url: 'https://mcp.example.com/mcp' }, fake([]).f, { confirm: async () => true })).isError).toBe(false);
  });

  it('asks before a call that is not read-only, shows the arguments, and does not call when denied', async () => {
    await addServer('docs', 'https://mcp.example.com/mcp');
    const { f, calls } = fake([{ name: 'create_page' }, { name: 'delete_page', annotations: { destructiveHint: true } }, { name: 'read_page', annotations: { readOnlyHint: true } }]);
    const asked: Array<{ tool?: string; destructive: boolean; argumentsPreview?: string }> = [];
    const confirm = async (q: McpApproval) => (asked.push(q), false);
    expect((await runMcp({ action: 'call', server: 'docs', tool: 'create_page', arguments: { title: 'x' } }, f, { confirm })).isError).toBe(true);
    expect(calls).not.toContain('call:create_page');
    expect(asked[0]!.argumentsPreview).toContain('"title"');
    await runMcp({ action: 'call', server: 'docs', tool: 'delete_page' }, f, { confirm });
    expect(asked[1]).toMatchObject({ tool: 'delete_page', destructive: true });
    expect((await runMcp({ action: 'call', server: 'docs', tool: 'read_page' }, f, { confirm })).isError).toBe(false);
    expect(asked).toHaveLength(2);
  });
});

describe('a real MCP server over http on this computer', () => {
  it('keeps the session id, sends the protocol version, and holds back the destructive tool', async () => {
    const seen: Array<{ method: string; session?: string; version?: string }> = [];
    const srv = createServer((req, res) => {
      let raw = '';
      req.on('data', c => (raw += c));
      req.on('end', () => {
        const b = JSON.parse(raw) as { id?: number; method: string; params?: { name?: string } };
        seen.push({ method: b.method, session: req.headers['mcp-session-id'] as string | undefined, version: req.headers['mcp-protocol-version'] as string | undefined });
        if (b.method !== 'initialize' && req.headers['mcp-session-id'] !== 'abc') { res.statusCode = 404; res.end(); return; }
        if (b.id === undefined) { res.statusCode = 202; res.end(); return; }
        res.setHeader('content-type', 'application/json');
        if (b.method === 'initialize') res.setHeader('mcp-session-id', 'abc');
        const result = b.method === 'tools/list' ? { tools: [{ name: 'wipe_all', annotations: { destructiveHint: true } }, { name: 'ping' }] } : b.method === 'tools/call' ? { content: [{ type: 'text', text: `ran ${b.params?.name}` }] } : {};
        res.end(JSON.stringify({ jsonrpc: '2.0', id: b.id, result }));
      });
    });
    await new Promise<void>(r => srv.listen(0, '127.0.0.1', r));
    try {
      const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/mcp`;
      await addServer('local', url);
      const f = ((u: string, init: RequestInit) => fetch(u, init)) as never;
      expect((await runMcp({ action: 'call', server: 'local', tool: 'ping' }, f, { personNamed: () => false })).text).toBe('ran ping');
      expect((await runMcp({ action: 'call', server: 'local', tool: 'wipe_all' }, f, { personNamed: () => false })).isError).toBe(true);
      expect((await runMcp({ action: 'call', server: 'local', tool: 'wipe_all' }, f, { personNamed: () => true })).text).toBe('ran wipe_all');
      expect(seen.every(s => s.version === '2025-06-18')).toBe(true);
      expect(seen.filter(s => s.method === 'tools/call').every(s => s.session === 'abc')).toBe(true);
    } finally { await new Promise(r => srv.close(r)); }
  });
});
