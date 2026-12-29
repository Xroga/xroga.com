import assert from 'node:assert/strict';
import test from 'node:test';
import { runBuildTool, type Builder } from './buildWorker';
import type { Given } from '../browserBuilder/loop';

test('the builder is given the files themselves, never a secret one, and is told what is missing', async () => {
  let got: Given | undefined;
  const builder: Builder = { start: async (_id, _request, _earlier, _repo, given) => { got = given; }, view: () => ({ running: false }), stop: () => undefined };
  const held: Record<string, string> = { 'C:\\r\\src\\a.ts': 'export const a = 1;', 'C:\\r\\.env': 'KEY=x', 'C:\\r\\.npmrc': 'KEY=x', 'C:\\r\\credentials.json': 'KEY=x' };
  await runBuildTool({ task: 'use it', files: [...Object.keys(held), 'C:\\r\\gone.ts'] }, { asked: 'use it', read: async (path) => held[path] }, new AbortController().signal, builder);
  assert.match(got!.material!, /export const a = 1;/);
  assert.doesNotMatch(got!.material!, /KEY=x/);
  assert.match(got!.material!, /Not given to you[^\n]*gone\.ts/);
});
