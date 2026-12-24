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

test('a build that runs is finished at once, with no second pass over it', async () => {
  let repairs = 0;
  const done = await runBuild(newBuildSession('1', 'x'), { ...base, repair: async () => { repairs++; return {}; } });
  assert.equal(done.status, 'done');
  assert.equal(repairs, 0);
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

test('the builder may look again for as long as each look finds something new, and stops when one finds nothing new', async () => {
  const start = { ...newBuildSession('3b', 'x', { 'a.ts': 'a' }), repo: { name: 'o/r', branch: 'main', outline: '- lib/b.ts\n- lib/c.ts\n- lib/d.ts' } };
  const replies: Written[] = [
    { need: { read: ['lib/b.ts'], search: [], web: [] } },
    { need: { read: ['lib/c.ts'], search: [], web: [] } },
    { need: { read: ['lib/d.ts'], search: [], web: [] } },
    { 'a.ts': 'new' },
  ];
  const shelf: Record<string, string> = { 'lib/b.ts': 'b', 'lib/c.ts': 'c', 'lib/d.ts': 'd' };
  let looks = 0;
  const done = await runBuild(start, { ...base,
    write: async () => replies.shift()!,
    look: async (need) => { looks++; const name = need.read[0]!; return { files: { [name]: shelf[name]! }, notes: '' }; } });
  assert.equal(looks, 3);
  assert.equal(done.status, 'done');
  assert.equal(done.base!['lib/d.ts'], 'd');

  const again = { ...newBuildSession('3c', 'x', { 'a.ts': 'a' }), repo: { name: 'o/r', branch: 'main', outline: '- lib/b.ts' } };
  const stuck = await runBuild(again, { ...base,
    write: async () => ({ need: { read: ['lib/b.ts'], search: [], web: [] } }),
    look: async () => ({ files: { 'lib/b.ts': 'b' }, notes: '' }) });
  assert.equal(stuck.status, 'needs_reader', 'a look that brings nothing new is not repeated forever');
});

test('an unclear request is asked about instead of guessed', async () => {
  const stopped = await runBuild(newBuildSession('4', 'do it'), { ...base, write: async () => ({ question: 'What should be built?' }) });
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

test('a build is given the whole conversation, however long', () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: i === 0 ? 'Use only plain CSS, no frameworks' : `turn ${i}` }));
  const given = givenWithBuild(history);
  assert.match(given?.material ?? '', /plain CSS/);
  assert.match(given?.material ?? '', /turn 11/);
  assert.match(given?.material ?? '', /turn 3\b/);
});

test('every new look-up in a step is answered, and its notes add up', async () => {
  const replies: Written[] = [
    { need: { read: [], search: [], web: ['stripe checkout docs'] } },
    { need: { read: [], search: [], web: ['stripe webhooks'] } },
    { need: { read: [], search: [], web: [], docs: ['supabase auth'] } },
    { 'index.html': 'done' },
  ];
  const seen: Array<string | undefined> = [];
  let looks = 0;
  const done = await runBuild(newBuildSession('5', 'x'), { ...base,
    write: async (_r, _p, _e, _s, _b, more) => { seen.push(more?.notes); return replies.shift()!; },
    look: async (need) => { looks++; return { files: {}, notes: 'found ' + JSON.stringify(need.web.length ? need.web : need.docs) }; } });
  assert.equal(done.status, 'done');
  assert.equal(looks, 3);
  assert.match(seen[3]!, /checkout[\s\S]*webhooks[\s\S]*supabase/);
});

test('the same look-up again gets a reminder, a third time asks the person', async () => {
  const same: Written = { need: { read: [], search: [], web: ['Stripe docs '] } };
  let looks = 0;
  const notes: Array<string | undefined> = [];
  const stopped = await runBuild(newBuildSession('6', 'x'), { ...base,
    write: async (_r, _p, _e, _s, _b, more) => { notes.push(more?.notes); return { need: { read: [], search: [], web: [notes.length % 2 ? 'stripe docs' : ' Stripe docs'] } }; },
    look: async () => { looks++; return { files: {}, notes: 'docs' }; } });
  assert.equal(looks, 1, 'looked up once');
  assert.match(notes[2]!, /already shown above/);
  assert.equal(stopped.status, 'needs_reader');
  void same;
});

test('a change that leaves every file as it was is repaired, never called done', async () => {
  const start = newBuildSession('7', 'make the title red', { 'index.html': '<h1>Hi</h1>' });
  const failures: string[][] = [];
  const done = await runBuild(start, { ...base,
    write: async () => ({ 'index.html': '<h1>Hi</h1>' }),
    repair: async (_r, _f, problems) => { failures.push([...problems]); return { 'index.html': '<h1 style="color:red">Hi</h1>' }; } });
  assert.match(failures[0]!.join(' '), /changed no file/);
  assert.equal(done.files['index.html'], '<h1 style="color:red">Hi</h1>');
  assert.equal(done.status, 'done');
});

test('every look-up and what it found is kept for the build card', async () => {
  const replies: Written[] = [{ need: { read: ['lib/a.ts'], search: [], web: ['vite config'] } }, { 'index.html': 'x' }];
  const done = await runBuild(newBuildSession('8', 'x'), { ...base, write: async () => replies.shift()!, look: async () => ({ files: { 'lib/a.ts': 'a' }, notes: 'Vite docs say...' }) });
  assert.deepEqual(done.lookups![0]!.asked, ['read: lib/a.ts', 'web: vite config']);
  assert.match(done.lookups![0]!.found, /Vite docs/);
  assert.deepEqual(done.lookups![0]!.files, ['lib/a.ts']);
});
