import assert from 'node:assert/strict';
import { test } from 'node:test';
import { givenWithBuild } from './given';
import { staticProblems } from './guards';
import { newBuildSession, runBuild, type BuilderDeps, type Written } from './loop';
import { checksDocument } from './programs';
import { createRunner } from './runner';

const ok = { failures: [], checked: ['Opened the page'], unchecked: [] };
const base: BuilderDeps = {
  plan: async () => ['Build'], write: async () => ({ 'index.html': 'a' }), repair: async () => ({}), check: async () => ok, save: async () => {},
};

test('a review that finds something missing is repaired once, then the build is done', async () => {
  let reviews = 0;
  const asked: string[][] = [];
  const done = await runBuild(newBuildSession('1', 'x'), { ...base,
    review: async () => { reviews++; return ['The total is missing.']; },
    repair: async (_r, _f, failures) => { asked.push([...failures]); return { 'index.html': 'b' }; } });
  assert.equal(done.status, 'done');
  assert.equal(reviews, 1);
  assert.deepEqual(asked, [['The total is missing.']]);
});

test('a cut-off reply is continued with what is already written', async () => {
  const replies: Written[] = [{ files: { 'a.js': '1' }, partial: true }, { 'b.js': '2' }];
  const given: unknown[] = [];
  const done = await runBuild(newBuildSession('2', 'x'), { ...base, write: async (_r, _p, _e, _s, _b, more) => { given.push(more?.written); return replies.shift()!; } });
  assert.deepEqual(done.files, { 'a.js': '1', 'b.js': '2' });
  assert.deepEqual(given, [undefined, ['a.js']]);
});

test('files the model asks to see are looked up once and then written against', async () => {
  const start = { ...newBuildSession('3', 'x', { 'a.ts': 'a' }), repo: { name: 'o/r', branch: 'main', outline: '- lib/b.ts\n  export function b()\n- lib/c.ts' } };
  const replies: Written[] = [{ need: { read: ['lib/b.ts'], search: [], web: [] } }, { 'a.ts': 'new' }];
  let outline: string | undefined;
  const done = await runBuild(start, { ...base,
    write: async (_r, _p, _e, _s, _b, more) => { outline = more?.outline; return replies.shift()!; },
    look: async () => ({ files: { 'lib/b.ts': 'b' }, notes: '' }) });
  assert.equal(done.status, 'done');
  assert.equal(outline, '- lib/c.ts');
  assert.equal(done.base!['lib/b.ts'], 'b');
});

test('an unclear request is asked about instead of guessed', async () => {
  const stopped = await runBuild(newBuildSession('4', 'do it'), { ...base, plan: async () => ({ plan: [], question: 'What should be built?' }) });
  assert.equal(stopped.status, 'needs_reader');
  assert.equal(stopped.question, 'What should be built?');
});

test('later requests carry the earlier ones, and a chosen version is the one changed', async () => {
  const data = new Map<string, string>();
  const runner = createRunner(() => ({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } }), async () => base);
  runner.setOwner('me');
  await runner.start('a', 'first');
  await runner.start('b', 'second', 'a');
  runner.pick('a');
  await runner.start('c', 'third', 'b');
  assert.deepEqual(runner.view('b').session!.history, ['first']);
  assert.deepEqual(runner.view('c').session!.history, ['first']);
  assert.equal(runner.picked(), undefined);
});

test('a new secret key in the code is a failure; one already there and a public key are not', () => {
  const key = 'sk_live_' + 'a'.repeat(24);
  assert.equal(staticProblems({ 'a.js': key }).length, 1);
  assert.equal(staticProblems({ 'a.js': key + ';' }, { 'a.js': key }).length, 0);
  assert.equal(staticProblems({ 'a.js': 'sb_publishable_' + 'a'.repeat(30), 'package.json': '{' }).length, 1);
});

test('checks written for a page are added to it and cannot close their own script', () => {
  const page = checksDocument('<html><body><p>x</p></body></html>', 'check("a", () => "</script>")', 'n');
  assert.match(page, /__runChecks/);
  assert.doesNotMatch(page, /"<\/script>"/);
});

test('the chat before a build and its attached files go with it; addresses are not sent as files', () => {
  const given = givenWithBuild([{ role: 'user', content: 'my prices: tea 2' }, { role: 'assistant', content: '```xroga-build\nabc\n```' }],
    [{ url: 'data:text/plain;base64,aGk=', name: 'a.txt' }, { url: 'https://example.com/a.png' }])!;
  assert.match(given.material!, /tea 2/);
  assert.doesNotMatch(given.material!, /xroga-build/);
  assert.equal(given.attachments!.length, 1);
  assert.equal(givenWithBuild([], []), undefined);
});
