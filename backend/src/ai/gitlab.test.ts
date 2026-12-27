import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gitlabNamed } from './gitlab.js';
import { readOpenSource, takeFromRepositories } from './openSource.js';

const published: Record<string, string> = { LICENSE: 'MIT', 'README.md': 'How it works.', 'src/a.js': 'export const a = 1;' };
const gitlab = (async (address: unknown) => {
  const url = new URL(String(address));
  if (url.host !== 'gitlab.com' || !url.pathname.startsWith('/api/v4/projects/g%2Fsub%2Fp/')) return new Response('', { status: 404 });
  if (url.pathname.endsWith('/repository/tree')) return new Response(JSON.stringify(Object.keys(published).map((path) => ({ path, type: 'blob' }))));
  const path = decodeURIComponent(url.pathname.split('/repository/files/')[1]!.replace(/\/raw$/, ''));
  return published[path] !== undefined ? new Response(published[path]) : new Response('', { status: 404 });
}) as typeof fetch;

test('a GitLab address names its project, version and file, and nothing else does', () => {
  assert.deepEqual(gitlabNamed('https://gitlab.com/g/sub/p'), { repo: 'gitlab:g/sub/p', version: 'HEAD' });
  assert.deepEqual(gitlabNamed('https://gitlab.com/g/p/-/blob/main/src/a.js'), { repo: 'gitlab:g/p', version: 'main', file: 'src/a.js' });
  assert.equal(gitlabNamed('https://example.com/g/p'), undefined);
  assert.equal(gitlabNamed('https://gitlab.com/g/../p'), undefined);
});

test('a GitLab repository is read, and its files are copied with its licence', async () => {
  const told = await readOpenSource(['https://gitlab.com/g/sub/p'], gitlab);
  assert.match(told, /How it works\./);
  assert.match(told, /src\/a\.js|src\//);
  const { files } = await takeFromRepositories('\`\`\`take\ngitlab.com/g/sub/p src -> lib\n\`\`\`', gitlab);
  assert.equal(files['lib/a.js'], 'export const a = 1;');
  assert.equal(files['vendor/p/LICENSE'], 'MIT');
});
