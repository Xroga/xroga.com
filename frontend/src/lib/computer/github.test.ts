import assert from 'node:assert/strict';
import test from 'node:test';
import { githubTool } from './github';

const disk: Record<string, string> = { 'index.html': 'x'.repeat(130_000), 'src/main.js': 'const a = 1;', 'src/logo.png': 'PNG', '.env': 'A=1', 'node_modules/three/x.js': 'no', 'src/config.js': 'API_KEY = [hidden]', 'odd.dat': 'a\u0000b' };
function computer(root: string, slash: string) {
  const asked: string[] = [];
  const call = async (tool: string, args: Record<string, unknown>) => {
    const path = String(args.path); asked.push(`${tool} ${path}`);
    const inside = path.slice(root.length).split(slash).join('/').replace(/^\//, '');
    if (tool === 'read') { const at = Number(args.from), text = disk[inside]!; return { ok: true, result: { text: text.slice(at, at + 60_000), more: at + 60_000 < text.length } }; }
    const names = new Map<string, boolean>();
    for (const key of Object.keys(disk)) if (!inside || key.startsWith(`${inside}/`)) { const rest = key.slice(inside ? inside.length + 1 : 0).split('/'); names.set(rest[0]!, rest.length > 1); }
    return { ok: true, result: { total: names.size, entries: [...names].map(([name, folder]) => ({ path: `${path}${slash}${name}`, folder, bytes: 10 })) } };
  };
  return { call, asked };
}

test('a folder is handed over whole, without packages, keys and binaries, and what stays is named', async () => {
  for (const [root, slash] of [['C:\\g\\My Game', '\\'], ['/home/a/My Game', '/']] as const) {
    const { call, asked } = computer(root, slash); let sent: Record<string, unknown> = {}, card = '';
    const answer = await githubTool({ from: root + slash }, { call, send: async body => { sent = body; return { repository: 'a/My-Game', address: 'https://github.com/a/My-Game', review: '/dashboard/actions/confirm/1' }; }, onCard: text => { card = text; } });
    assert.equal(sent.name, 'My-Game');
    assert.deepEqual((sent.files as { path: string; content: string }[]).map(f => [f.path, f.content.length]).sort(), [['index.html', 130_000], ['src/main.js', 12]]);
    const result = answer.result as { done: boolean; leftOut: string[] };
    assert.equal(result.done, false);
    assert.equal(result.leftOut.length, 4);
    assert.match(card, /^\[Review and push 2 files to a\/My-Game\]\(\/dashboard\/actions\/confirm\/1\)$/);
    assert.ok(!asked.some(a => /node_modules|\.env|png/.test(a)), 'keys, packages and pictures are not even read');
  }
});

test('an address of a repository is taken as its name, and a refusal reaches the model in words', async () => {
  const { call } = computer('/p/x', '/'); let sent: Record<string, unknown> = {};
  const answer = await githubTool({ from: '/p/x', name: 'x1', repository: 'https://github.com/a/b.git' }, { call, send: async body => { sent = body; throw Error('GitHub is not connected to Xroga yet.'); } });
  assert.equal(sent.repository, 'a/b');
  assert.deepEqual(answer, { ok: false, error: 'GitHub is not connected to Xroga yet.' });
  assert.equal((await githubTool({}, { call, send: async () => { throw Error('no'); } })).ok, false);
});
