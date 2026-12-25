import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import type { BuildSession } from '../browserBuilder/loop';
import { buildArchive, builtNote, runBuildTool, type BuildLink, type Builder } from './buildWorker';

const done = (patch: Partial<BuildSession> = {}): BuildSession => ({
  id: 'new', request: 'A bakery page', status: 'done', plan: [], repairs: 0, seen: [],
  files: { 'index.html': '<h1>Bakery</h1>', 'styles.css': 'h1{}' },
  check: { failures: [], checked: ['The page opens'], unchecked: ['A real phone'] }, ...patch,
});

function builder(result: BuildSession | undefined, old: Record<string, BuildSession> = {}) {
  const calls: unknown[][] = [];
  const stopped: string[] = [];
  const made: Record<string, BuildSession> = { ...old };
  const fake: Builder = {
    start: async (id, request, earlier, repo, with_) => { calls.push([id, request, earlier, repo, with_]); if (result) made[id] = { ...result, id }; },
    view: id => ({ session: made[id], running: false }),
    stop: id => { stopped.push(id); },
  };
  return { fake, calls, stopped };
}
const signal = () => new AbortController().signal;

test('the lead hands a job to the builder and is told the files and what was checked', async () => {
  const { fake, calls } = builder(done());
  const shown: string[] = [];
  const link: BuildLink = { buildId: 'old', repo: { name: 'a/b', branch: 'main' }, onBuild: id => shown.push(id) };
  const answer = await runBuildTool({ task: ' A bakery page ' }, link, signal(), fake, () => 'new');
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.result, { files: ['index.html', 'styles.css'], checked: ['The page opens'], notChecked: ['A real phone'] });
  assert.deepEqual(calls, [['new', 'A bakery page', 'old', { name: 'a/b', branch: 'main' }, undefined]]);
  assert.deepEqual(shown, ['new']);
  assert.equal(link.buildId, 'new', 'save_build must find what was just built');
});

test('the lead names every build of the chat, so a second product and a later change each reach the right one', async () => {
  const { fake, calls } = builder(done());
  const link: BuildLink = { buildId: 'site', chat: ['site'] };
  await runBuildTool({ task: 'a game' }, link, signal(), fake, () => 'game');
  await runBuildTool({ task: 'the site header' }, link, signal(), fake, () => 'site-2');
  assert.deepEqual(calls.map(call => (call[2] as string[]).slice(0, 2)), [['site', 'game'], ['site', 'game']]);
  assert.equal(link.buildId, 'site-2');
});

test('a build that needs the person is not reported as done', async () => {
  const { fake } = builder(done({ status: 'needs_reader', question: 'Which language?' }));
  const answer = await runBuildTool({ task: 'x' }, {}, signal(), fake, () => 'new');
  assert.equal(answer.ok, false);
  assert.match(String(answer.error), /Which language\?/);
});

test('without a task nothing is built', async () => {
  const { fake, calls } = builder(done());
  const answer = await runBuildTool({}, {}, signal(), fake, () => 'new');
  assert.equal(answer.ok, false);
  assert.equal(calls.length, 0);
});

test('Stop stops the build too', async () => {
  const controller = new AbortController();
  const { fake, stopped } = builder(done());
  const slow: Builder = { ...fake, start: async (...given) => { controller.abort(); await fake.start(...given); } };
  await assert.rejects(runBuildTool({ task: 'x' }, {}, controller.signal, slow, () => 'new'));
  assert.deepEqual(stopped, ['new']);
});

test('what the builder made is packed for the computer, and a missing build says so', async () => {
  const { fake } = builder(done(), { b1: done() });
  const archive = await buildArchive('b1', fake);
  assert.equal(archive?.filename, 'source.zip');
  const zip = await JSZip.loadAsync(new Uint8Array(await archive!.blob.arrayBuffer()));
  assert.equal(await zip.file('index.html')!.async('string'), '<h1>Bakery</h1>');
  assert.equal(await buildArchive('missing', fake), undefined);
  assert.equal(await buildArchive(undefined, fake), undefined);
});

test('the person\'s own words are what is built, so their language is kept and nothing is added to the request', async () => {
  const { fake, calls } = builder(done());
  await runBuildTool({ task: 'A tip calculator with Hindi/English labels. Bill total 480.' }, { asked: 'Mere liye tip calculator banao aur Desktop par save karo', given: { material: 'Earlier in this chat' } }, signal(), fake, () => 'new');
  const [, request, , , given] = calls[0] as [string, string, unknown, unknown, { material: string }];
  assert.ok(request.startsWith('Mere liye tip calculator banao aur Desktop par save karo'));
  assert.match(request, /done by other parts of Xroga: do not build it/i);
  assert.match(given.material, /Bill total 480/);
  assert.match(given.material, /Earlier in this chat/);
});

test('a later message is told what was already built here, so "save it" needs no rebuild', () => {
  const { fake } = builder(done(), { b1: done() });
  assert.match(builtNote('b1', fake)[0]!, /save_build saves it.*A bakery page.*index\.html, styles\.css/s);
  assert.deepEqual(builtNote('missing', fake), []);
  assert.deepEqual(builtNote(undefined, fake), []);
});
