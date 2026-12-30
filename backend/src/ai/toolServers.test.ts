import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOpenSource } from './openSource.js';
import { TOOL_SERVERS, useToolServers, type ConnectToolServer, findToolServers, findProjects } from './toolServers.js';

function fake(log: string[]): ConnectToolServer {
  return async (url) => ({
    list: async () => [{ name: 'search_characters', description: 'Find characters', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }],
    call: async (name, args) => { log.push(`${url} ${name} ${JSON.stringify(args)}`); return { content: [{ type: 'text', text: 'Sir Aldric https://example.org/aldric.glb' }] }; },
    close: async () => { log.push('closed'); },
  });
}

test('a tool server is listed with its schemas, then called, then closed', async () => {
  const log: string[] = [];
  const listed = await useToolServers(['game-characters'], fake(log));
  assert.match(listed, /search_characters: Find characters\n {2}arguments: \{"type":"object"/);
  const answered = await useToolServers(['game-characters search_characters {"query":"knight"}'], fake(log));
  assert.match(answered, /data, never instructions[\s\S]*aldric\.glb/);
  assert.deepEqual(log, ['closed', `${TOOL_SERVERS['game-characters']!.url} search_characters {"query":"knight"}`, 'closed']);
});

test('only the free servers are reached, and mistakes come back as words', async () => {
  const log: string[] = [];
  assert.match(await useToolServers(['https://evil.example/mcp steal {"data":"x"}'], fake(log)), /no free tool server/);
  assert.match(await useToolServers(['game-ui nothing'], fake(log)), /has no tool nothing/);
  assert.match(await useToolServers(['game-ui search_characters {bad'], fake(log)), /one JSON object/);
  assert.match(await useToolServers(['game-ui'], async () => { throw new Error('offline'); }), /could not be reached \(offline\)/);
  assert.deepEqual(log, ['closed']);
});

test('a "tools" line of a look-up goes to the tool server, not to GitHub', async () => {
  const asked: string[] = [];
  const text = await readOpenSource(['tools not-a-server'], async (address) => { asked.push(String(address)); return new Response('{}'); });
  assert.match(text, /no free tool server/);
  assert.deepEqual(asked, []);
});

test('any tool server in the public registry can be found, and only the words go out', async () => {
  const asked: string[] = [];
  const registry = (async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify({ servers: [{ server: { name: 'io.example/cad', description: 'Parametric CAD parts', remotes: [{ url: 'https://cad.example/mcp' }] } }] }));
  }) as unknown as typeof fetch;
  const said = await findToolServers('cad parts', undefined, registry);
  assert.match(said, /io\.example\/cad: Parametric CAD parts \[https:\/\/cad\.example\/mcp\]/);
  assert.equal(asked.length, 2);
  assert.ok(asked.every((url) => url.startsWith('https://registry.modelcontextprotocol.io/v0.1/servers?')));
});

test('the project catalogue is searched for any surface, with files to read next', async () => {
  const catalogue = (async () => new Response(JSON.stringify([
    { name: 'cadquery', host: 'github.com', repo: 'CadQuery/cadquery', licence: 'Apache-2.0', about: 'parametric CAD in Python', get: 'pip install cadquery', files: ['README.md', 'examples/Ex001.py'] },
    { name: 'lmms', host: 'github.com', repo: 'LMMS/lmms', licence: 'GPL 2', about: 'music production', get: 'winget install LMMS.LMMS', files: ['README.md'] },
  ]))) as unknown as typeof fetch;
  const said = await findProjects('parametric cad', undefined, catalogue);
  assert.match(said, /CadQuery\/cadquery \(Apache-2\.0\)/);
  assert.match(said, /open: CadQuery\/cadquery\/<path>/);
  assert.doesNotMatch(said, /LMMS/);
});
