import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { PLAY } from './browserCheck';
import { modelSteps } from './modelSteps';
import { checksDocument, programDocument } from './programs';
import { newBuildSession, runBuild, type BuilderDeps, type CheckResult } from './loop';

const pass: CheckResult = { failures: [], checked: ['Opened the page'], unchecked: [] };
const frame = 'x'.repeat(1_000);

function world(overrides: Partial<BuilderDeps> = {}, checks: CheckResult[] = []) {
  const calls: string[] = [];
  const deps: BuilderDeps = {
    plan: async () => [],
    write: async () => { calls.push('write'); return { 'index.html': '<p>plain</p>' }; },
    repair: async () => { calls.push('repair'); return { 'index.html': '<p>better</p>' }; },
    check: async () => { calls.push('check'); return checks.shift() ?? pass; },
    picture: async () => { calls.push('picture'); return frame; },
    review: async () => { calls.push('review'); return ['Add shadows']; },
    save: async () => {},
    ...overrides,
  };
  return { deps, calls };
}
const build = (deps: BuilderDeps, request = 'Make a racing game') => runBuild(newBuildSession('g', request), deps);

test('a game is looked at again after each repair and stops when nothing is left to change', async () => {
  let looks = 0;
  const { deps, calls } = world({ review: async () => { calls.push('review'); return looks++ ? [] : ['Add shadows']; } });
  const done = await build(deps);
  assert.equal(done.status, 'done');
  assert.equal(done.files['index.html'], '<p>better</p>');
  assert.deepEqual(calls, ['write', 'check', 'picture', 'review', 'repair', 'check', 'picture', 'review']);
  assert.ok(done.plan.every((step) => step.status === 'done'));
  calls.length = 0;
  await runBuild({ ...done, status: 'repairing', check: { ...pass, failures: ['raised'] } }, deps);
  assert.ok(!calls.includes('review'));
});

test('no more than three repairs are ever made, and the last one is looked at too', async () => {
  let version = 0;
  const { deps, calls } = world({ repair: async () => { calls.push('repair'); return { 'index.html': `<p>v${++version}</p>` }; } });
  const done = await build(deps);
  assert.equal(calls.filter((call) => call === 'review').length, 4);
  assert.equal(calls.filter((call) => call === 'repair').length, 3);
  // What the last look still saw is told, not dropped.
  assert.ok(done.check!.unresolved! > 0);
  assert.match(done.check!.unchecked.join(' '), /Seen when it was looked at/);
  assert.equal(done.status, 'done');
  assert.equal(done.files['index.html'], '<p>v3</p>');
});

test('a later pass that breaks the game falls back to the last version that worked', async () => {
  let version = 0;
  const { deps, calls } = world({ repair: async () => ({ 'index.html': `<p>v${++version}</p>` }) }, [pass, pass, { failures: ['It raised an error'], checked: [], unchecked: [] }]);
  const done = await build(deps);
  assert.equal(done.files['index.html'], '<p>v1</p>');
  assert.equal(done.status, 'done');
  assert.equal(calls.filter((call) => call === 'review').length, 2);
});

test('other requests, and a game with nothing to change, are left as they are', async () => {
  const site = world();
  await build(site.deps, 'Make a bakery website');
  // Every build is looked over, a website too, not only a game.
  assert.deepEqual(site.calls.slice(0, 2), ['write', 'check']);
  assert.ok(site.calls.includes('review'));
  const good = world({ review: async () => [] });
  const done = await build(good.deps);
  assert.equal(done.files['index.html'], '<p>plain</p>');
  assert.ok(!good.calls.includes('repair'));
});

test('a change that breaks the game, blanks it or fails leaves the working version', async () => {
  const broken = world({}, [pass, { failures: ['It raised an error'], checked: [], unchecked: [] }]);
  let looks = 0;
  const blank = world({ picture: async () => (looks++ ? 'x' : frame) });
  const thrown = world({ repair: async () => { throw new Error('No balance'); } });
  const blind = world({ review: async () => { throw new Error('down'); } });
  const asks = world({ repair: async () => ({ question: 'Which?' }) });
  for (const { deps } of [broken, blank, thrown, blind, asks]) {
    const done = await build(deps);
    assert.equal(done.status, 'done');
    assert.equal(done.files['index.html'], '<p>plain</p>');
    assert.deepEqual(done.check!.failures, []);
  }
  assert.equal(broken.calls.filter((call) => call === 'repair').length, 1);
});

test('the look-over is sent once, even when it gets no answer', async () => {
  let sent = 0;
  const steps = modelSteps(async () => { sent++; throw Object.assign(new Error('busy'), { status: 503 }); });
  await assert.rejects(steps.review!('game', {}, 'data:image/jpeg;base64,AA'));
  assert.equal(sent, 1);
});

test('only the sealed check frame keeps WebGL drawings', () => {
  assert.match(checksDocument('<html><head></head><body></body></html>', '', 'n'), /<head><script>[^<]*preserveDrawingBuffer/);
  const app = { 'package.json': '{"dependencies":{"react":"18"}}', 'src/main.tsx': 'export default 1', 'index.html': '<div id="root"></div>' };
  assert.match(programDocument(app, 'n')!, /preserveDrawingBuffer/);
  assert.doesNotMatch(programDocument(app, 'preview')!, /preserveDrawingBuffer/);
});

test('the look-over goes through the title menu by its start buttons and nothing else', async () => {
  const clicked: string[] = [];
  const button = (text: string, inLink = false) => ({ textContent: text, getClientRects: () => [1], closest: () => (inLink ? {} : null), click: () => clicked.push(text) });
  const menu = [button('How to play'), button('Download game'), button('Start', true), button('Settings'), button('Google it'), button('Set sail'), button('Start Hunt')];
  const window: Record<string, unknown> & { __before?: () => Promise<void> } = { requestAnimationFrame: () => 0 };
  const event = class {};
  runInNewContext(PLAY, {
    window, setTimeout: (done: () => void) => { queueMicrotask(done); return 0; }, clearTimeout: () => {}, getComputedStyle: () => ({}),
    KeyboardEvent: event, PointerEvent: event, MouseEvent: event,
    document: { body: { dispatchEvent: () => true }, querySelector: () => null, querySelectorAll: () => menu },
  });
  await window.__before!();
  assert.deepEqual(clicked, ['Set sail', 'Start Hunt']);
});

test('what a look saw and no kept version answers is told as unresolved, never as passed', async () => {
  const { deps } = world({ repair: async () => ({}) });
  const done = await build(deps);
  assert.equal(done.status, 'done');
  assert.equal(done.check!.unresolved, 1);
  assert.match(done.check!.unchecked[0]!, /not yet improved: .*Add shadows/);
});
