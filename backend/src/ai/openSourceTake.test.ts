import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeFromRepositories } from './openSource.js';

const published: Record<string, string> = { LICENSE: 'MIT', 'src/a.js': 'export const a = 1;', 'src/b/c.js': 'export const c = 3;', 'src/logo.png': 'x', '.env': 'KEY=1' };
const github = (async (address: unknown) => {
  const url = String(address);
  if (url.startsWith('https://api.github.com/repos/o/r/git/trees/')) return new Response(JSON.stringify({ tree: Object.keys(published).map((path) => ({ path, type: 'blob' })) }));
  const path = url.split('/o/r/HEAD/')[1];
  return path && published[path] !== undefined ? new Response(published[path]) : new Response('', { status: 404 });
}) as typeof fetch;

test('a reply copies the files and folders of a repository exactly, with its licence', async () => {
  const { files, problems } = await takeFromRepositories('```take\no/r src -> lib\no/r src/a.js -> one.js\n```', github);
  assert.deepEqual(Object.keys(files).sort(), ['lib/a.js', 'lib/b/c.js', 'one.js', 'vendor/r/LICENSE']);
  assert.equal(files['one.js'], 'export const a = 1;');
  assert.match(problems.join(' '), /binary files of o\/r are not copied.*src\/logo\.png/);
});

test('nothing outside the project, no secret file and no unreadable repository is copied', async () => {
  const { files, problems } = await takeFromRepositories('```take\no/r src/a.js -> ../../x.js\no/r .env\no/missing src\nnot a line\n```', github);
  assert.deepEqual(Object.keys(files), ['vendor/r/LICENSE']);
  assert.ok(problems.some((one) => /o\/missing@HEAD could not be read/.test(one)));
  assert.ok(problems.some((one) => /write it as owner\/name/.test(one)));
});
