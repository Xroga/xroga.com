// A real, public, key-less MCP server: lists its tools and calls one read-only tool, with no key and nothing of the person's sent. Run with XROGA_LIVE_MCP=1.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addServer, clearToolLists, runMcp } from '@src/agent/mcp-client';

const store: Record<string, unknown> = {};
beforeEach(() => {
  clearToolLists();
  vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) } } });
});

describe.skipIf(!process.env.XROGA_LIVE_MCP)('a real third-party MCP server', () => {
  it('lists tools and answers a read-only call', async () => {
    const f = ((u: string, init: RequestInit) => fetch(u, init)) as never;
    expect((await addServer('deepwiki', 'https://mcp.deepwiki.com/mcp')).ok).toBe(true);
    const tools = await runMcp({ action: 'tools', server: 'deepwiki' }, f);
    console.log(tools.text.slice(0, 900));
    expect(tools.isError).toBe(false);
    const call = await runMcp({ action: 'call', server: 'deepwiki', tool: 'read_wiki_structure', arguments: { repoName: 'facebook/react' } }, f, { personNamed: () => false });
    console.log(call.text.slice(0, 500));
    expect(call.isError).toBe(false);
  }, 120_000);
});
