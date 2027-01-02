import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { checkFromReport, PACE, PLAY } from './browserCheck';
import { previewCheckOf } from '../previewCheck';
import { modelSteps } from './modelSteps';
import { checksDocument, programDocument, TALL } from './programs';
import { ART_PASSES, newBuildSession, runBuild, type BuilderDeps, type CheckResult } from './loop';
import { buildSummary } from './summary';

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

test('repairs after a look are bounded, and what the last look saw gets one closing repair instead of a list', async () => {
  let version = 0;
  const { deps, calls } = world({ repair: async () => { calls.push('repair'); return { 'index.html': `<p>v${++version}</p>` }; } });
  const done = await build(deps);
  assert.equal(calls.filter((call) => call === 'review').length, ART_PASSES + 1);
  assert.equal(calls.filter((call) => call === 'repair').length, ART_PASSES + 1);
  assert.ok(!done.check!.unresolved);
  assert.doesNotMatch(done.check!.unchecked.join(' '), /Seen when it was looked at/);
  assert.equal(done.status, 'done');
  assert.equal(done.files['index.html'], `<p>v${ART_PASSES + 1}</p>`);
});

test('a closing repair that breaks the run keeps the working version and tells what was not improved', async () => {
  let version = 0;
  const checks = [...Array.from({ length: ART_PASSES + 1 }, () => pass), { failures: ['It raised an error'], checked: [], unchecked: [] }];
  const { deps } = world({ repair: async () => ({ 'index.html': `<p>v${++version}</p>` }) }, checks);
  const done = await build(deps);
  assert.equal(done.status, 'done');
  assert.equal(done.files['index.html'], `<p>v${ART_PASSES}</p>`);
  assert.match(done.check!.unchecked.join(' '), /Seen when it was looked at/);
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

const slow = 'script.js waits 500 ms on purpose, although nothing is loading. Removing that wait makes the page faster.';

test('what the check noticed is fixed before the build is finished, and is then no longer listed', async () => {
  const asked: string[][] = [];
  const { deps } = world({ review: async () => [], repair: async (_r, _f, failures) => { asked.push([...failures]); return { 'index.html': '<p>quick</p>' }; } },
    [{ ...pass, unchecked: [slow], improve: [slow] }, pass]);
  const done = await build(deps, 'Make a bakery website');
  assert.equal(done.status, 'done');
  assert.equal(done.files['index.html'], '<p>quick</p>');
  assert.match(asked[0]!.join(' '), /fix this too: script\.js waits 500 ms/);
  assert.deepEqual(done.check!.unchecked, []);
  assert.match(buildSummary(done), /\*\*Complete\.\*\*/);
});

test('a note the repair cannot remove is asked for once and then told as still to improve, not as unchecked', async () => {
  const noted: CheckResult = { ...pass, unchecked: [slow], improve: [slow] };
  const { deps, calls } = world({ review: async () => [] }, [noted, noted]);
  const done = await build(deps, 'Make a bakery website');
  assert.equal(calls.filter((call) => call === 'repair').length, 1);
  assert.match(buildSummary(done), /Still to improve \| script\.js/);
  assert.doesNotMatch(buildSummary(done), /Not checked/);
});

test('a canvas that cannot be read for an answer is still judged by whether it draws', () => {
  const report = { pressed: 1, failed: [], quiet: [], loadErrors: [], responded: false, canvas: true };
  assert.match(checkFromReport({ ...report, drawn: true }).checked.join(' '), /it draws and raised no errors/);
  assert.doesNotMatch(checkFromReport({ ...report, drawn: true }).unchecked.join(' '), /canvas/);
  assert.match(checkFromReport({ ...report, drawn: false }).improve![0]!, /draws nothing/);
  assert.match(checkFromReport(report).unchecked.join(' '), /cannot be read/);
});

test('the script that tries the controls is whole JavaScript', () => {
  const page = previewCheckOf('<html><head></head><body><canvas></canvas></body></html>', 'n');
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  assert.ok(scripts.length >= 2);
  for (const code of scripts) assert.doesNotThrow(() => new Function(code));
});

test('a game that runs slowly is repaired for speed, and the person is told what it measured', async () => {
  let looked = 0;
  const failures: string[][] = [];
  const { deps } = world({
    picture: async (_files, _signal, timed) => { timed?.(looked++ ? 20 : 200); return frame; },
    review: async () => [],
    repair: async (_request, _files, found) => { failures.push([...(found as string[])]); return { 'index.html': '<p>lighter</p>' }; },
  });
  const done = await build(deps);
  assert.equal(failures.length, 1);
  assert.match(failures[0]!.join(' '), /about 5 frames a second/);
  assert.equal(done.files['index.html'], '<p>lighter</p>');
  assert.match(done.check!.checked.join(' '), /about 50 frames a second/);
  assert.doesNotMatch(done.check!.unchecked.join(' '), /not yet smooth/);
});

test('a look that cannot be judged is said, never counted as looked at', async () => {
  const { deps } = world({ review: async () => { throw new Error('down'); } });
  const done = await build(deps);
  assert.match(done.check!.unchecked.join(' '), /could not be judged/);
  assert.ok(done.plan.some((step) => step.title === 'It could not be looked at while running'));
});

test('each running frame is timed and told as the middle cost of its loop', async () => {
  let now = 0;
  const context = {
    HTMLCanvasElement: { prototype: { getContext: () => null } }, Map, Uint8Array, Math,
    performance: { now: () => now }, setTimeout: (done: () => void) => { queueMicrotask(done); return 0; },
  } as unknown as Record<string, unknown>;
  context.window = context;
  const loop = () => { now += 30; };
  context.__before = async () => {};
  runInNewContext(PACE, context);
  const win = context as unknown as { __before: () => Promise<void>; __frameRun: (cb: () => void) => void; __paceMs: number; __beat?: () => void };
  let frames = 0;
  // A loop written as a new arrow each frame is still one loop.
  win.__beat = () => { if (frames++ < 8) win.__frameRun(() => loop()); };
  await win.__before();
  assert.equal(win.__paceMs, 30);
});

test('a button stretched into a block is told, a card that holds more is not', () => {
  const button = (text: string, height: number, children = 0) => ({ textContent: text, children: { length: children }, getBoundingClientRect: () => ({ height }) });
  const told: string[] = [];
  for (const list of [[button('Start', 48), button('Pick a car', 300, 2)], [button('Start Hunt', 236)]]) {
    const window = {} as { __tall: (note: (text: string) => void) => void };
    runInNewContext(TALL, { window, Math, document: { querySelectorAll: () => list } });
    window.__tall((text) => told.push(text));
  }
  assert.equal(told.length, 1);
  assert.match(told[0]!, /\u201cStart Hunt\u201d is 236 pixels tall/);
});
