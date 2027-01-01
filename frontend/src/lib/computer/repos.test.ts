import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../../../public/connect/repos.mjs', import.meta.url));
const list = JSON.parse(readFileSync(new URL('../../../public/connect/repo-catalog.json', import.meta.url), 'utf8')) as
  { name: string; host: string; repo: string; commit: string; licence: string; get: string; files: string[] }[];
const run = (args: string[]) => new Promise<{ code: number; out: string }>((done) =>
  execFile(process.execPath, [tool, ...args], { timeout: 60000 }, (error, out) => done({ code: typeof error?.code === 'number' ? error.code : error ? 1 : 0, out })));

test('every project in the catalogue is pinned to a commit and says how to get it', () => {
  assert.ok(list.length >= 80);
  assert.equal(new Set(list.map((one) => one.name.toLowerCase())).size, list.length);
  for (const one of list) {
    assert.match(one.commit, /^[0-9a-f]{40}$/, one.name);
    assert.match(one.host, /^(github\.com|gitlab\.com|gitlab\.gnome\.org)$/, one.name);
    assert.match(one.repo, /^[\w.-]+\/[\w.-]+$/, one.name);
    assert.ok(one.licence && one.get, one.name);
    assert.ok(one.files.every((path) => !path.split('/').includes('..')), one.name);
  }
});

test('a job finds its projects, and a path cannot leave the project', async () => {
  const found = await run(['find', 'video', 'timeline']);
  assert.equal(found.code, 0);
  assert.match(found.out, /OpenTimelineIO/);
  const shown = await run(['show', 'trimesh']);
  assert.match(shown.out, /github\.com\/mikedh\/trimesh at [0-9a-f]{12}, MIT/);
  const outside = await run(['read', 'trimesh', '../../other/repo/main/x']);
  assert.equal(outside.code, 2);
  assert.equal((await run(['show', 'no-such-project'])).code, 1);
});

test('a realistic person has a project and a tool that makes one', async () => {
  assert.match((await run(['find', 'realistic', 'people'])).out, /mpfb2/);
  const tool = readFileSync(new URL('../../../public/connect/humantool.py', import.meta.url), 'utf8');
  assert.match(tool, /HUMAN READY/);
});
