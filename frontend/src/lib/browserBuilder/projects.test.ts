import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { newBuildSession, type BuildFiles, type BuildSession, type More, type Written } from './loop';
import { modelSteps } from './modelSteps';
import { chatProjects, likelyProject } from './projects';
import { buildIdsIn, createRunner } from './runner';
import { loadSessions, saveSession } from './sessionStore';

const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } }; };
const digest = (files: BuildFiles) => createHash('sha256').update(JSON.stringify(Object.entries(files).sort())).digest('hex');

type Ask = { request: string; base?: BuildFiles; more?: More; material?: string };
/** A runner whose model is `reply`; every writing call is kept. */
function chat(reply: (ask: Ask) => Written) {
  const asks: Ask[] = [];
  const plans: string[] = [];
  const store = memory();
  const runner = createRunner(() => store, async (_repository, given) => ({
    plan: async (request: string) => { plans.push(request); return ['Write it']; },
    write: async (request: string, _plan: readonly string[], _effort: 'none' | 'high', _signal?: AbortSignal, base?: BuildFiles, more?: More) => {
      const ask = { request, base, more, material: given?.material };
      asks.push(ask);
      return reply(ask);
    },
    repair: async () => ({}),
    check: async () => ({ failures: [], checked: ['Opened'], unchecked: [] }),
  }));
  runner.setOwner('one');
  const ids: string[] = [];
  const say = async (id: string, request: string) => { await runner.start(id, request, [...ids]); ids.push(id); return runner.view(id).session!; };
  return { runner, store, asks, plans, ids, say };
}

test('one chat makes a website and a game, and each change stays in its own product', async () => {
  const { runner, asks, plans, say } = chat(({ request, base, more }) => {
    if (/bakery website/.test(request)) return { 'index.html': '<header>Bakery</header>', 'site.css': 'header{}' };
    if (/snake game/.test(request)) return base ? { project: 'new' } : { 'index.html': '<canvas></canvas>', 'game.js': 'let speed=1' };
    if (/bakery header/.test(request)) return { 'site.css': 'header{color:red}' };
    if (/smoother/.test(request)) return { 'game.js': 'let speed=2' };
    if (/Put the game/.test(request)) return more?.notes ? { 'game.js': 'let speed=2', 'index.html': '<header>Bakery</header><canvas></canvas>' } : base!['site.css'] ? { project: 1, use: true } : { project: 1 };
    throw new Error('unexpected ' + request);
  });
  const site = await say('a', 'Make a bakery website');
  const siteHash = digest(site.files);

  const game = await say('b', 'Now make a snake game');
  assert.deepEqual(Object.keys(game.files).sort(), ['game.js', 'index.html'], 'the game holds none of the website');
  assert.equal(game.base, undefined);
  assert.equal(game.status, 'done');
  assert.equal(digest(runner.view('a').session!.files), siteHash);

  // Its own words lead back to the website although the game is newer: no second call is needed.
  const before = asks.length, gameHash = digest(game.files);
  const site2 = await say('c', 'Make the bakery header red');
  assert.equal(asks.length, before + 1);
  assert.deepEqual(site2.files, { 'index.html': '<header>Bakery</header>', 'site.css': 'header{color:red}' });
  assert.equal(digest(runner.view('b').session!.files), gameHash, 'the game is untouched');
  assert.equal(site2.project, 'a');

  const game2 = await say('d', 'Make the snake move smoother');
  assert.equal(game2.files['game.js'], 'let speed=2');
  assert.equal(game2.files['site.css'], undefined);
  assert.equal(game2.project, 'b');

  // The two are joined only because it was asked for, and the website before it is still there to go back to.
  const siteHash2 = digest(site2.files);
  const joined = await say('e', 'Put the game into the bakery site');
  assert.match(asks.at(-1)!.more!.notes!, /let speed=2/);
  assert.match(joined.files['index.html']!, /Bakery.*canvas/);
  assert.equal(digest(joined.base!), siteHash2);
  runner.undo('e');
  assert.equal(digest(runner.view('e').session!.files), siteHash2);
  assert.equal(digest(runner.view('d').session!.files), digest(game2.files));
});

test('the model can send a request to another project by its number, with that project’s history and locks', async () => {
  let sent = false;
  const { runner, asks, say } = chat(({ request, base, more }) => {
    if (/shop/.test(request)) return { 'shop.html': '1' };
    if (/quiz/.test(request)) return base ? { project: 'new' } : { 'quiz.html': '1' };
    if (base!['quiz.html']) { sent = true; assert.match(more!.projects![0]!, /A shop.*shop\.html/); return { project: 1 }; }
    return { 'shop.html': '2' };
  });
  await say('a', 'A shop');
  runner.lock('a', 'logo.html');
  await say('b', 'A quiz');
  assert.doesNotMatch(asks.at(-1)!.material ?? '', /logo\.html/, 'the shop’s locks do not bind the quiz');
  const back = await say('c', 'इसे नीला कर दो');
  assert.ok(sent);
  assert.deepEqual([back.files, back.project, back.locked, back.history], [{ 'shop.html': '2' }, 'a', ['logo.html'], ['A shop']]);
  assert.match(asks.at(-1)!.material ?? '', /logo\.html/);
});

test('a project number that does not exist leaves the request with the files it was shown', async () => {
  const { say } = chat(({ base, more }) => (!base ? { 'a.html': '1' } : more?.projects ? { project: 7 } : { 'a.html': '2' }));
  await say('a', 'First');
  assert.deepEqual((await say('b', 'Change it')).files, { 'a.html': '2' });

  // A model that keeps moving is asked no further once it has moved: shop, quiz, then three calls for the last request.
  const restless = chat(({ request, base, more }) => (!base ? { [request + '.html']: '1' } : more?.projects ? { project: request === 'quiz' ? 'new' : 1 } : { 'done.html': '1' }));
  await restless.say('a', 'shop');
  await restless.say('b', 'quiz');
  const before = restless.asks.length;
  assert.deepEqual(Object.keys((await restless.say('c', 'again')).files), ['shop.html', 'done.html']);
  assert.equal(restless.asks.length, before + 3);
});

test('a build the person picked is changed without asking which project is meant', async () => {
  const { runner, asks, say } = chat(({ request, base }) => (/quiz/.test(request) && base ? { project: 'new' } : { 'a.html': request }));
  await say('a', 'A shop');
  await say('b', 'A quiz');
  runner.pick('a');
  const next = await say('c', 'Bigger');
  assert.equal(next.project, 'a');
  assert.equal(asks.at(-1)!.more?.projects, undefined);
});

test('builds saved before projects were recorded form one project for each chain of changes', () => {
  const at = (id: string, patch: Partial<BuildSession>): BuildSession => ({ ...newBuildSession(id, id), files: { 'a.html': id }, ...patch });
  const projects = chatProjects([at('one', {}), undefined, at('two', { base: { 'a.html': 'one' }, history: ['one'] }), at('three', { files: {}, history: ['one', 'two'] })]);
  assert.deepEqual(projects.map((one) => [one.project, one.latest.id]), [['one', 'two']], 'an attempt that made nothing does not hide the last that did');
  assert.equal(likelyProject('anything', projects)?.latest.id, 'two');
  assert.equal(likelyProject('anything', []), undefined);
});

test('many versions of one product never push out another product of the same person', () => {
  const store = memory();
  const save = (id: string, project: string) => saveSession(store, 'me', { ...newBuildSession(id, id), project, files: { 'a.html': id } });
  save('site', 'site');
  for (let i = 0; i < 30; i++) save('game-' + i, 'game-0');
  const kept = loadSessions(store, 'me').map((one) => one.id);
  assert.equal(kept[0], 'game-29');
  assert.ok(kept.includes('site'));
  assert.equal(kept.length, 12);
});

test('every build of a chat is read in order', () => {
  const block = (n: number) => ({ role: 'assistant', content: '```xroga-build\n' + `${n}`.repeat(8) + '-0000-4000-8000-000000000000\n```\n\ndone' });
  assert.deepEqual(buildIdsIn([block(1), { role: 'user', content: 'x' }, block(2)]).map((id) => id[0]), ['1', '2']);
});

test('the website can go live before the server: one that refuses the list of projects is asked without it', async () => {
  const asked: Array<Record<string, unknown>> = [];
  const old = modelSteps(async (body) => {
    asked.push(body);
    if (body.projects) throw Object.assign(new Error('This builder step is not valid.'), { status: 400 });
    return { files: { 'a.html': '2' } };
  }, () => 'attempt', false, async () => {});
  assert.deepEqual(await old.write('change it', ['a'], 'none', undefined, { 'a.html': '1' }, { projects: ['A shop'] }), { 'a.html': '2' });
  assert.equal(asked.length, 2);
  const refused = modelSteps(async () => { throw Object.assign(new Error('not valid'), { status: 400 }); }, () => 'attempt', false, async () => {});
  await assert.rejects(refused.write('change it', ['a'], 'none', undefined, undefined, {}), /not valid/, 'any other refusal is still shown');
});

test('a change that fails keeps the last working version one step away, and each build is timed from plan to check', async () => {
  const store = memory();
  let broken = false;
  const runner = createRunner(() => store, async () => ({
    plan: async () => ['Write it'],
    write: async () => (broken ? { 'index.html': 'broken' } : { 'index.html': 'works' }),
    repair: async () => ({}),
    check: async (files) => ({ failures: files['index.html'] === 'broken' ? ['The page does not open'] : [], checked: ['Opened'], unchecked: [] }),
  }));
  runner.setOwner('one');
  await runner.start('good', 'A page');
  broken = true;
  await runner.start('bad', 'Change it', ['good']);
  const bad = runner.view('bad').session!;
  assert.equal(bad.status, 'done');
  assert.match(bad.check!.unchecked.join(' '), /The page does not open/, 'the real fault is shown');
  assert.deepEqual(runner.view('good').session!.files, { 'index.html': 'works' });
  runner.undo('bad');
  assert.deepEqual(runner.view('bad').session!.files, { 'index.html': 'works' });
  const moments = performance.getEntriesByType('measure').filter((one) => one.name.startsWith('xroga:turn:build-good:')).map((one) => one.name.split(':').at(-1));
  assert.deepEqual(moments.sort(), ['checked', 'finished', 'first_file', 'planned', 'written']);
});

test('a second product in the same chat is a step the server accepts, and its first files stay in this browser', async () => {
  const { modelSteps } = await import('./modelSteps');
  const { builderStepSchema } = await import('../../../../backend/src/ai/browserBuilderStep');
  const sent: Array<Record<string, unknown>> = [];
  const steps = modelSteps(async (body) => { sent.push(JSON.parse(JSON.stringify(body))); return body.step === 'plan' ? { plan: ['Make the game'] } : { files: { 'index.html': '<p>x</p>' } }; },
    undefined, false, undefined, { material: 'Earlier in this chat: …', others: [{ name: 'chat-build-1', files: { 'index.html': 'jet' } }] });
  await steps.plan('Build a runner game', 'none');
  await steps.write('Build a runner game', ['Make the game'], 'none', undefined, { 'index.html': 'jet', 'game.js': 'x'.repeat(900_000) }, { projects: [] });
  await steps.repair('Build a runner game', { 'index.html': 'jet' }, ['It does not start'], 'none');
  assert.equal(sent.length, 3);
  for (const body of sent) {
    assert.equal('others' in body, false);
    const read = builderStepSchema.safeParse(body);
    assert.ok(read.success, JSON.stringify(read.success ? '' : read.error.issues));
  }
  // A page newer than the server may send something it does not know yet: that is no reason to stop the build.
  assert.ok(builderStepSchema.safeParse({ ...sent[1], somethingNew: 1 }).success);
});
