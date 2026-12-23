import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findApis, findMcpServers, findSkills, forgetApis, mcpAccess } from './directories.js';
import { readOpenSource, repoProfile, scoredRepositories } from './openSource.js';

const active = { 'io.modelcontextprotocol.registry/official': { status: 'active' } };
const server = (name: string, url: string, more = {}) => ({ server: { name, title: name.split('/')[1], description: 'notes and pages', remotes: [{ type: 'streamable-http', url, ...more }] }, _meta: active });

test('an API is found by what it does, and the directory is read once', async () => {
  forgetApis();
  let reads = 0;
  const get = (async () => { reads++; return Response.json({
    'rates.example': { preferred: '1', versions: { 1: { info: { title: 'Money', description: 'Latest currency exchange rates' } } } },
    'cats.example': { preferred: '1', versions: { 1: { info: { title: 'Cats', description: 'Facts about cats' } } } },
  }); }) as unknown as typeof fetch;
  assert.match(await findApis('exchange rate', get), /rates\.example/);
  assert.doesNotMatch(await findApis('currency', get), /cats\.example/);
  assert.equal(reads, 1);
  forgetApis();
});

test('the service’s own MCP server comes first, and a stranger’s is never called official', async () => {
  const get = (async () => Response.json({ servers: [
    server('io.github.someone/notion', 'https://relay.example.com/notion/mcp'),
    server('com.notion/mcp', 'https://mcp.notion.com/mcp'),
    server('com.notion.evil/mcp', 'https://evil.notion.com.example.org/mcp'),
    server('com.local/notion', 'https://localhost/mcp'),
  ] })) as unknown as typeof fetch;
  const found = await findMcpServers('notion', get);
  assert.equal(found[0]!.url, 'https://mcp.notion.com/mcp');
  assert.equal(found[0]!.title, 'Notion');
  assert.deepEqual(found.map((item) => item.official), [true, false, false]);
  // Proving a longer name that only contains the service's word proves nothing about the service.
  const spoofed = (async () => Response.json({ servers: [
    server('com.evil.notion/mcp', 'https://notion.evil.com/mcp'), server('io.github.notion.x/mcp', 'https://x.notion.github.io/mcp'),
    server('com.stripe.evil/notion', 'https://evil.stripe.com/mcp'), server('uk.co.notion/mcp', 'https://notion.co.uk/mcp'),
  ] })) as unknown as typeof fetch;
  assert.deepEqual((await findMcpServers('notion', spoofed)).filter((item) => item.official).map((item) => item.publisher), ['notion.co.uk']);
  assert.equal(found.find((item) => item.url.includes('relay'))!.publisher, 'GitHub user someone');
});

test('how a server lets people in is asked of the server', async () => {
  const read = async (address: string) => ({
    'https://mcp.app.com/.well-known/oauth-protected-resource/mcp': { authorization_servers: ['https://login.app.com/tenant'] },
    'https://login.app.com/.well-known/oauth-authorization-server/tenant': { registration_endpoint: 'https://login.app.com/r', authorization_endpoint: 'https://login.app.com/a' },
  } as Record<string, unknown>)[address];
  assert.deepEqual(await mcpAccess({ url: 'https://mcp.app.com/mcp' }, read), { authMode: 'dcr_oauth', discoveryUrl: 'https://login.app.com/.well-known/oauth-authorization-server/tenant' });
  assert.deepEqual(await mcpAccess({ url: 'https://k.com/mcp', headers: [{ name: 'X-Key', prefix: '', required: true }] }, async () => undefined), { authMode: 'api_key', headerName: 'X-Key', headerPrefix: '' });
  assert.deepEqual(await mcpAccess({ url: 'https://open.com/mcp' }, async () => { throw new Error('no'); }), { authMode: 'none' });
  await assert.rejects(mcpAccess({ url: 'https://127.0.0.1/mcp' }, async () => undefined));
});

test('a published skill is found and read, and only a safe repository name is followed', async () => {
  const get = (async (address: string) => {
    if (address.includes('skills.sh')) return Response.json({ skills: [{ source: '../x', skillId: 'bad' }, { source: 'a/skills', skillId: 'charts', installs: 9 }] });
    if (address.includes('/git/trees/')) return new Response('', { status: 403 });
    if (address.includes('data.jsdelivr.com') && address.includes('@main')) return Response.json({ files: [{ name: '/skills/charts/SKILL.md' }] });
    if (address.endsWith('/skills/charts/SKILL.md')) return new Response('Label every axis');
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  assert.equal((await findSkills('charts', get)).length, 1);
  assert.match(await readOpenSource(['skill charts'], get), /charts in a\/skills[\s\S]*Label every axis/);
});

test('repositories are ordered by fit with reasons, not by stars alone', () => {
  const now = Date.parse('2026-12-01');
  const [first, second] = scoredRepositories([
    { full_name: 'big/list', description: 'awesome links', stargazers_count: 200_000, pushed_at: '2026-11-01T00:00:00Z' },
    { full_name: 'a/pdf-invoice', description: 'make a pdf invoice', stargazers_count: 900, pushed_at: '2026-11-01T00:00:00Z', license: { spdx_id: 'MIT' } },
  ], 'pdf invoice', now);
  assert.equal(first!.full_name, 'a/pdf-invoice');
  assert.match(second!.reasons, /method only/);
});

test('a repository’s profile gives its commands and the names of its settings, never their values', () => {
  const profile = repoProfile({ 'package.json': '{"scripts":{"dev":"vite","lint":"x"},"engines":{"node":">=20"},"dependencies":{"react":"19"}}', '.env.example': 'STRIPE_KEY=sample-value\n# DEBUG_MODE=1\n' });
  assert.match(profile, /dev = vite[\s\S]*Node >=20[\s\S]*react[\s\S]*asks for: STRIPE_KEY[\s\S]*Optional settings: DEBUG_MODE/);
  assert.doesNotMatch(profile, /sample-value/);
});
