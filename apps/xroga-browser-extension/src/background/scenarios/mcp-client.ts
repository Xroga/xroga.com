// The MCP client against a real public server (DeepWiki, no key): add it, list its tools, and call one, from inside the extension, with no credentials.
import { addServer, listServers, removeServer, runMcp, type McpFetch } from '../../agent/mcp-client';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-mcp-client',
  set: 'C',
  title: 'a real public MCP server is added, its tools listed, and one tool called',
  covers: 'mcp tool: add, tools, call over Streamable HTTP with event-stream answers, remove; no credentials sent',
  async run() {
    const f = ((url: string, init: RequestInit) => fetch(url, init)) as unknown as McpFetch;
    await removeServer('deepwiki');
    const added = await runMcp({ action: 'add', name: 'deepwiki', url: 'https://mcp.deepwiki.com/mcp' }, f);
    const tools = await runMcp({ action: 'tools', server: 'deepwiki' }, f);
    const call = await runMcp({ action: 'call', server: 'deepwiki', tool: 'read_wiki_structure', arguments: { repoName: 'facebook/react' } }, f);
    const refused = await addServer('plain', 'http://example.com/mcp');
    const removed = await runMcp({ action: 'remove', name: 'deepwiki' }, f);
    const checks: Record<string, boolean> = {
      added: !added.isError,
      toolsListed: !tools.isError && /read_wiki_structure/.test(tools.text) && /ask_wiki_question/.test(tools.text),
      called: !call.isError && call.text.length > 100 && /react/i.test(call.text),
      plainHttpRefused: refused.ok === false,
      removed: !removed.isError && (await listServers()).every(s => s.name !== 'deepwiki'),
    };
    return outcome(
      'DeepWiki is added, offers read_wiki_structure and ask_wiki_question, answers a call about facebook/react, and is removed; plain http to a remote host is refused',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), tools: tools.text.slice(0, 300), call: call.text.slice(0, 300) }),
      Object.values(checks).every(Boolean),
    );
  },
});
