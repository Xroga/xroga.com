import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBuildSession, runBuild, type BuilderDeps, type BuildSession, type CheckResult } from './loop';

const pass: CheckResult = { failures: [], checked: ['Opened the page'], unchecked: [] };
const fail = (message: string): CheckResult => ({ failures: [message], checked: [], unchecked: [] });

function world(checks: CheckResult[], overrides: Partial<BuilderDeps> = {}) {
  const calls: string[] = [];
  const saved: BuildSession[] = [];
  let version = 0;
  const deps: BuilderDeps = {
    plan: async (_r, effort) => { calls.push('plan:' + effort); return ['Make the page', 'Style it']; },
    write: async (_r, _p, effort) => { calls.push('write:' + effort); return { 'index.html': '<p>v0</p>', 'script.js': 'broken' }; },
    repair: async (_r, _f, _x, effort) => { calls.push('repair:' + effort); return { 'script.js': 'fixed ' + ++version }; },
    check: async () => { calls.push('check'); return checks.shift() ?? pass; },
    save: async (session) => { saved.push(structuredClone(session)); },
    ...overrides,
  };
  return { deps, calls, saved };
}

test('a first repair is quick too, and only a passing build is done', async () => {
  const { deps, calls } = world([fail('The button does nothing'), pass]);
  const done = await runBuild(newBuildSession('s1', 'Build a timer'), deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(calls, ['write:none', 'check', 'repair:none', 'check']);
  assert.equal(done.repairs, 1);
  assert.equal(done.files['script.js'], 'fixed 1');
  assert.equal(done.files['index.html'], '<p>v0</p>');
  assert.ok(done.plan.every((step) => step.status === 'done'));
});

test('only a problem that a repair did not remove thinks long', async () => {
  const same = world([fail('Broken'), fail('Broken'), fail('Broken'), pass]);
  await runBuild(newBuildSession('s1b', 'Build'), same.deps);
  assert.deepEqual(same.calls.filter((call) => call.startsWith('repair')), ['repair:none', 'repair:none', 'repair:high']);
  const other = world([fail('Broken'), fail('Something else'), pass]);
  await runBuild(newBuildSession('s1c', 'Build'), other.deps);
  assert.deepEqual(other.calls.filter((call) => call.startsWith('repair')), ['repair:none', 'repair:none']);
});

test('it keeps repairing while repairs change something, with no fixed number of tries', async () => {
  const { deps } = world(Array.from({ length: 7 }, () => fail('Still wrong')).concat(pass));
  const done = await runBuild(newBuildSession('s2', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.equal(done.repairs, 7);
});

test('the same problem on unchanged files is repaired with other methods and never handed to the reader', async () => {
  const calls: string[] = [];
  const { deps } = world([], { repair: async () => ({}), check: async () => { calls.push('check'); return fail('Broken'); } });
  const result = await runBuild(newBuildSession('s3', 'Build'), deps);
  assert.equal(result.status, 'done');
  assert.equal(result.question, undefined);
  assert.deepEqual(result.check!.failures, []);
  assert.ok(result.check!.unchecked.includes('Broken'));
  assert.ok(calls.filter((call) => call === 'check').length > 2);
});

test('a saved session continues without paying for finished steps again', async () => {
  const first = world([fail('x')], { repair: async () => { throw new Error('Your plan balance is used up.'); } });
  const paused = await runBuild(newBuildSession('s4', 'Build'), first.deps);
  assert.equal(paused.status, 'needs_reader');
  assert.match(paused.question!, /balance is used up\. The work so far is saved\./);
  assert.equal(first.saved.at(-1)!.files['script.js'], 'broken');
  const second = world([pass]);
  const done = await runBuild(first.saved.at(-1)!, second.deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(second.calls, ['check']);
});

test('cancelling stops before the next step and nothing unchecked is called done', async () => {
  const control = new AbortController();
  const { deps, calls } = world([], { write: async () => { control.abort(); return { 'index.html': 'x' }; } });
  const result = await runBuild(newBuildSession('s5', 'Build'), deps, control.signal);
  assert.equal(result.status, 'cancelled');
  assert.ok(!calls.includes('check'));
});

test('no files is a question, never a finished build', async () => {
  
  assert.equal((await runBuild(newBuildSession('s7', 'Build'), world([], { write: async () => ({}) }).deps)).status, 'needs_reader');
});

test('a change that could not be applied is repaired even though the old files still run', async () => {
  const asked: string[][] = [];
  const { deps } = world([pass, pass], {
    write: async () => ({ files: {}, unapplied: ['A change to script.js was not made'] }),
    repair: async (_r, _f, failures) => { asked.push([...failures]); return { 'script.js': 'new' }; },
  });
  const done = await runBuild(newBuildSession('s9', 'Change it', { 'script.js': 'old' }), deps);
  assert.equal(done.status, 'done');
  assert.equal(done.files['script.js'], 'new');
  assert.deepEqual(asked, [['A change to script.js was not made']]);
});

test('a problem that survives a repair asks for a different fix', async () => {
  const asked: string[][] = [];
  let version = 0;
  const { deps } = world([fail('Blank page'), fail('Blank page'), pass], {
    repair: async (_r, _f, failures) => { asked.push([...failures]); return { 'script.js': 'try ' + ++version }; },
  });
  await runBuild(newBuildSession('s10', 'Build'), deps);
  assert.equal(asked[0]!.length, 1);
  assert.match(asked[1]![0]!, /different way/);
});

/** A saved build whose shares are still to be written. */
const split = (id: string) => ({ ...newBuildSession(id, 'a big app'), status: 'writing' as const, plan: [{ id: 'step-0', title: 'Make it', status: 'active' as const }], parts: [['index.html'], ['script.js']], agreement: 'ids' });
const sharedDeps = (write: BuilderDeps['write']): BuilderDeps => ({
  plan: async () => ({ plan: ['Make it'], parts: [['index.html'], ['script.js']], agreement: 'ids' }),
  write, repair: async () => ({}),
  check: async () => ({ failures: [], checked: [], unchecked: [] }),
  save: async () => {},
});

test('shares of a large build are written at the same time and each keeps only its own files', async () => {
  let running = 0, most = 0;
  const done = await runBuild(split('s1'), sharedDeps(async (_request, _plan, _effort, _signal, _base, more) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    return { [more!.part!.files[0]!]: 'mine', [more!.part!.others[0]!]: 'not mine' };
  }));
  assert.equal(most, 2);
  assert.deepEqual(done.files, { 'index.html': 'mine', 'script.js': 'mine' });
  assert.equal(done.status, 'done');
});

test('a share that fails is finished by the ordinary writing step', async () => {
  const asked: Array<string[] | undefined> = [];
  const done = await runBuild(split('s2'), sharedDeps(async (_request, _plan, _effort, _signal, base, more) => {
    if (more?.part && !more.part.first) throw new Error('no answer');
    if (more?.part) return { 'index.html': 'page' };
    asked.push(more?.written);
    assert.deepEqual(base, { 'index.html': 'page' });
    return { 'script.js': 'rest' };
  }));
  assert.deepEqual(asked, [['index.html']]);
  assert.deepEqual(done.files, { 'index.html': 'page', 'script.js': 'rest' });
  assert.equal(done.status, 'done');
});

test('a change to files already there goes straight to writing, with no plan call', async () => {
  const { deps, calls } = world([pass]);
  const done = await runBuild(newBuildSession('s-change', 'Make the button say Reserve', { 'index.html': '<button>Book</button>' }), deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(calls, ['write:none', 'check']);
});

test('a problem that stays is told to the next repair as a possible limit of the preview, and repairing goes on', async () => {
  const asked: string[][] = [];
  let written = 0;
  const { deps } = world([fail('Illegal invocation'), fail('Illegal invocation'), pass], { repair: async (_r, _f, failures) => { asked.push([...failures]); return { 'script.js': 'try ' + ++written }; } });
  const result = await runBuild(newBuildSession('s9', 'Build'), deps);
  assert.equal(result.status, 'done');
  assert.doesNotMatch(asked[0]!.join(' '), /preview/);
  assert.match(asked[1]!.join(' '), /preview may be unable to run that call/);
});

test('a problem that survives repairs is tried a different way each time, and the build still finishes', async () => {
  const told: string[] = [];
  let version = 0;
  const { deps } = world(Array.from({ length: 6 }, () => fail('Still wrong')).concat(pass), {
    repair: async (_r, _f, failures) => { told.push(failures[0]!); return { 'script.js': 'try ' + ++version }; },
  });
  const done = await runBuild(newBuildSession('s9', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.equal(told[0], 'Still wrong');
  assert.equal(new Set(told.slice(1)).size, 5);
});
