import test from 'node:test';
import assert from 'node:assert/strict';
import { describeChecks, failingPart, isChecksLine } from './githubChecks.js';

const at = '2026-12-23T17:29:30.7342494Z ';
const LOG = [
  '##[group]Run npm ci', 'npm ci', '##[endgroup]', 'added 900 packages',
  '##[group]Run npm test', 'npm test', '##[endgroup]', '\u001b[31mnot ok 3 - total is wrong\u001b[0m', 'expected 12, got 10',
  '##[error]Process completed with exit code 1.', '##[group]Run actions/cache@v4', 'cleaning up', '##[error]src/cart.ts(4,2): error TS2322: no',
].map((line) => at + line).join('\n');

test('a log gives the failing step and what it printed, not the steps that passed nor the cleaning up', () => {
  const told = failingPart(LOG);
  assert.match(told, /^Step: npm test\n/);
  assert.match(told, /not ok 3 - total is wrong\nexpected 12, got 10\nerror: Process completed/);
  assert.match(told, /error: src\/cart\.ts\(4,2\)/);
  assert.doesNotMatch(told, /added 900 packages|cleaning up|2026-12-23|\u001b/);
});

test('failing checks of every kind are told, a log that cannot be read is said, and an unread list is never called clean', async () => {
  const paths: string[] = [];
  const json = async (path: string) => {
    paths.push(path);
    if (path.includes('/check-runs?')) return { total_count: 3, check_runs: [
      { id: 7, name: 'test', status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' }, output: { annotations_count: 2 } },
      { id: 8, name: 'lint', status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' } },
      { id: 9, name: 'build', status: 'completed', conclusion: 'success' },
    ] };
    if (path.includes('/annotations')) return [{ path: '.github', start_line: 9, annotation_level: 'failure', message: 'Process completed with exit code 1.' }, { path: 'src/cart.ts', start_line: 4, annotation_level: 'failure', message: 'wrong type' }];
    return { statuses: [{ context: 'Vercel', state: 'failure', description: 'Deployment failed' }] };
  };
  const jobLog = async (id: number) => { if (id === 8) throw new Error('gone'); return LOG; };
  const told = await describeChecks('me/shop', 'feat/cart', { json, jobLog });
  assert.ok(paths.every((path) => path.startsWith('/repos/me/shop/')) && paths[0]!.includes('feat%2Fcart'));
  assert.match(told, /3 of 4 failed/);
  assert.match(told, /test \(failure\)\nsrc\/cart\.ts:4 wrong type\nStep: npm test/);
  assert.match(told, /lint \(failure\)\nIts log could not be read/);
  assert.match(told, /Vercel \(failure\): Deployment failed/);
  const refused = async () => { throw new Error('403'); };
  assert.match(await describeChecks('me/shop', 'main', { json: refused, jobLog }), /could not be read on GitHub, so it is not known what failed/);
  assert.match(await describeChecks('me/shop', 'main', { json: async (path) => { if (path.includes('/check-runs')) throw new Error('403'); return { statuses: [] }; }, jobLog }), /none were run\. Could not be read: its check runs/);
});

test('only the exact line asks for checks, so a package of that name is still looked up', () => {
  assert.ok(isChecksLine(' checks ') && isChecksLine('GitHub checks'));
  assert.ok(!isChecksLine('checks how to use it') && !isChecksLine('check-disk-space usage'));
});

test('the failed check of a large project is found on any page', async () => {
  const good = Array.from({ length: 100 }, (_, id) => ({ id, name: `ok ${id}`, status: 'completed', conclusion: 'success' }));
  const told = await describeChecks('big/app', 'main', { jobLog: async () => '', json: async (path) => path.includes('/status') ? { statuses: [] }
    : path.includes('page=2') ? { total_count: 101, check_runs: [{ id: 500, name: 'types', status: 'completed', conclusion: 'failure', output: { title: 'Type error in cart.ts' } }] } : { total_count: 101, check_runs: good } });
  assert.match(told, /1 of 101 failed/); assert.match(told, /Type error in cart\.ts/); assert.doesNotMatch(told, /Could not be read/);
});
