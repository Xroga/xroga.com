import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importedFiles, linkedFiles, newBuildSession, runBuild, type BuilderDeps, type BuildSession, type CheckResult } from './loop';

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
  assert.deepEqual(calls, ['plan:high', 'write:none', 'check', 'repair:high', 'check']);
  assert.equal(done.repairs, 1);
  assert.equal(done.files['script.js'], 'fixed 1');
  assert.equal(done.files['index.html'], '<p>v0</p>');
  assert.ok(done.plan.every((step) => step.status === 'done'));
});

test('a first failure thinks hard, the same problem again thinks hardest', async () => {
  const same = world([fail('Broken'), fail('Broken'), fail('Broken'), pass]);
  await runBuild(newBuildSession('s1b', 'Build'), same.deps);
  assert.deepEqual(same.calls.filter((call) => call.startsWith('repair')), ['repair:high', 'repair:max', 'repair:max']);
  const other = world([fail('Broken'), fail('Something else'), pass]);
  await runBuild(newBuildSession('s1c', 'Build'), other.deps);
  assert.deepEqual(other.calls.filter((call) => call.startsWith('repair')), ['repair:high', 'repair:high']);
});

test('it keeps repairing while repairs change something, with no fixed number of tries', async () => {
  const { deps } = world([fail('A'), fail('B'), fail('C'), fail('D'), fail('E'), fail('F'), fail('G'), pass]);
  const done = await runBuild(newBuildSession('s2', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.equal(done.repairs, 7);
  // The same problem left in place by three repairs in a row is noted and the page is shown.
  const stuck = world(Array.from({ length: 30 }, () => fail('Still wrong')));
  const shown = await runBuild(newBuildSession('s2b', 'Build'), stuck.deps);
  assert.equal(shown.status, 'done');
  assert.ok(shown.repairs <= 4);
  assert.ok(shown.check!.unchecked.includes('Still wrong'));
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

test('a check the builder wrote for itself stops holding the build back after two repairs, and is told as a note', async () => {
  const own = fail('The check “an empty search shows a field error” failed: an error message should appear next to the field');
  const { deps, calls } = world(Array.from({ length: 9 }, () => own));
  const done = await runBuild(newBuildSession('s2own', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.equal(done.repairs, 2);
  assert.deepEqual(done.check!.failures, []);
  assert.ok(done.check!.unchecked.some((note) => note.includes('an empty search shows a field error')));
  assert.equal(calls.filter((call) => call.startsWith('repair')).length, 2);
  // A fault the opened page itself showed is still repaired until it is gone.
  const real = world([fail('A script on the page failed: a'), fail('A script on the page failed: b'), fail('A script on the page failed: c'), fail('A script on the page failed: d'), pass]);
  const fixed = await runBuild(newBuildSession('s2real', 'Build'), real.deps);
  assert.equal(fixed.repairs, 4);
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
  assert.equal(new Set(told.slice(1)).size, told.length - 1);
  // Three repairs that leave it in place end the waiting.
  assert.ok(told.length <= 4);
});

const PAGE = '<link rel="stylesheet" href="styles.css"><script src="https://cdn.example.com/x.js"></script><script src="script.js"></script>';

test('linkedFiles names the local scripts first, then the stylesheets, and skips addresses and the checks file', () => {
  assert.deepEqual(linkedFiles(PAGE + '<script src="./app/main.mjs?v=2"></script><script src="xroga.test.js"></script>'), ['script.js', 'app/main.mjs', 'styles.css']);
  assert.deepEqual(linkedFiles('<style>p{}</style><script>1</script>'), []);
});

test('a new page is written first, then the files it links are written at the same time from that page', async () => {
  const asked: Array<{ shell?: boolean; files?: string[]; agreement?: string; first?: boolean; others?: string[] }> = [];
  let running = 0;
  let most = 0;
  const { deps, calls } = world([pass], {
    write: async (_r, _p, _e, _s, base, more) => {
      asked.push({ shell: more?.shell, files: more?.part?.files, agreement: more?.part?.agreement, first: more?.part?.first, others: more?.part?.others });
      if (more?.shell) return { 'index.html': PAGE };
      running++; most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      const name = more!.part!.files[0]!;
      return { files: { [name]: 'body of ' + name, ...(more!.part!.first ? { 'xroga.test.js': 'check()' } : {}), 'rogue.js': 'not mine' }, report: more!.part!.first ? 'I built it' : undefined };
    },
  });
  const done = await runBuild(newBuildSession('p1', 'Build a page'), deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(Object.keys(done.files).sort(), ['index.html', 'script.js', 'styles.css', 'xroga.test.js']);
  assert.equal(done.files['script.js'], 'body of script.js');
  assert.equal(done.report, 'I built it');
  assert.equal(most, 2, 'the two linked files are written at the same time');
  assert.equal(asked.length, 3);
  assert.equal(asked[0]!.shell, true);
  assert.deepEqual(asked[1]!.files, ['script.js']);
  assert.equal(asked[1]!.first, true);
  assert.ok(asked[1]!.agreement!.includes(PAGE));
  assert.deepEqual(asked[2]!.others, ['index.html', 'script.js']);
  assert.deepEqual(calls.filter((call) => call !== 'check'), ['plan:high']);
});

test('a page that links nothing, or a whole project, is finished by the first reply alone', async () => {
  const asked: boolean[] = [];
  const { deps } = world([pass], { write: async (_r, _p, _e, _s, _b, more) => { asked.push(Boolean(more?.shell)); return { files: { 'index.html': '<p>all inline</p>', 'xroga.test.js': 'check()' }, report: 'Done' }; } });
  const done = await runBuild(newBuildSession('p2', 'Build a page'), deps);
  assert.deepEqual(asked, [true]);
  assert.equal(done.status, 'done');
  assert.equal(done.report, 'Done');
});

test('a linked file that was not delivered is left to the ordinary writing step, which continues from what is there', async () => {
  const asked: Array<{ shell?: boolean; written?: string[] }> = [];
  const { deps } = world([pass], {
    write: async (_r, _p, _e, _s, _b, more) => {
      asked.push({ shell: more?.shell, written: more?.written });
      if (more?.shell) return { 'index.html': PAGE };
      if (more?.part) return more.part.files[0] === 'script.js' ? { 'script.js': 'js' } : {};
      return { files: { 'styles.css': 'css' }, report: 'Finished' };
    },
  });
  const done = await runBuild(newBuildSession('p3', 'Build a page'), deps);
  assert.equal(done.status, 'done');
  assert.equal(done.files['styles.css'], 'css');
  assert.equal(done.files['script.js'], 'js');
  assert.deepEqual(asked.at(-1)!.written?.sort(), ['index.html', 'script.js']);
});

test('a large new build cut off by its length writes the rest of the files it links at the same time', async () => {
  let running = 0;
  let most = 0;
  const kinds: string[] = [];
  const { deps } = world([pass], {
    write: async (_r, _p, _e, _s, _base, more) => {
      kinds.push(more?.shell ? 'shell' : more?.part ? 'part' : 'continue');
      if (more?.shell) return { files: { 'index.html': PAGE + '</body></html>' }, partial: true };
      running++; most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      const name = more!.part!.files[0]!;
      return { files: { [name]: 'body of ' + name } };
    },
  });
  const done = await runBuild(newBuildSession('p2', 'Build a big page'), deps);
  assert.equal(done.status, 'done');
  assert.equal(most, 2);
  assert.deepEqual(kinds, ['shell', 'part', 'part'], 'no sequential continuation call is made');
});

test('the modules a framework entry imports but nobody wrote are found, named like their importer', () => {
  const files = {
    'src/App.tsx': "import Board from './components/Board';\nimport { useStore } from './store';\nimport './app.css';\nimport React from 'react';\nexport default function App(){return null}",
    'src/store.ts': "export const useStore = () => 1;",
    'src/main.tsx': "import App from './App';",
  };
  assert.deepEqual(importedFiles(files).sort(), ['src/app.css', 'src/components/Board.tsx']);
  assert.deepEqual(importedFiles({ ...files, 'src/components/Board.tsx': 'x', 'src/app.css': 'y' }), []);
});

test('a new framework build with unwritten imports has them written at the same time from the files already there', async () => {
  const kinds: string[] = [];
  let running = 0; let most = 0;
  const { deps } = world([pass], {
    write: async (_r, _p, _e, _s, _b, more) => {
      kinds.push(more?.shell ? 'shell' : more?.part ? 'part' : 'continue');
      if (more?.shell) return { 'package.json': '{}', 'src/App.tsx': "import A from './components/A';\nimport B from './components/B';" };
      running++; most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      const name = more!.part!.files[0]!;
      assert.match(more!.part!.agreement, /src\/App\.tsx/);
      return { files: { [name]: 'export default 1' } };
    },
  });
  const done = await runBuild(newBuildSession('f1', 'Build a big React app'), deps);
  assert.equal(done.status, 'done');
  assert.equal(most, 2);
  assert.deepEqual(kinds, ['shell', 'part', 'part']);
  assert.ok(done.files['src/components/A.tsx'] && done.files['src/components/B.tsx']);
});

test('every file of a large build is written at the same time, with no fixed number of writers', async () => {
  let running = 0;
  let most = 0;
  const page = '<link rel="stylesheet" href="a.css"><link rel="stylesheet" href="b.css"><script src="c.js"></script><script src="d.js"></script><script src="e.js"></script></body></html>';
  const { deps } = world([pass], {
    write: async (_r, _p, _e, _s, _base, more) => {
      if (more?.shell) return { files: { 'index.html': page }, partial: true };
      running++; most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 30));
      running--;
      const name = more!.part!.files[0]!;
      return { files: { [name]: 'body of ' + name } };
    },
  });
  const done = await runBuild(newBuildSession('p3', 'Build a very big page'), deps);
  assert.equal(done.status, 'done');
  assert.equal(most, 5);
});

test('a new build is planned first and takes the plan’s skills, shares and depth; a change is not planned', async () => {
  const asked: Array<{ part?: string[]; effort?: string; skills?: string[] }> = [];
  const { deps } = world([pass], {
    plan: async () => ({ plan: ['Build the world', 'Build the player'], skills: ['three-d'], parts: [['world.js'], ['player.js']], agreement: 'export names', depth: 'max' }),
    write: async (_r, _p, _e, _s, _b, more) => {
      asked.push({ part: more?.part?.files, effort: more?.effort, skills: more?.skills });
      return { files: Object.fromEntries(more!.part!.files.map((name) => [name, 'body of ' + name])) };
    },
  });
  const done = await runBuild(newBuildSession('d1', 'Build an open world game'), deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(asked.map((one) => one.part), [['world.js'], ['player.js']]);
  assert.ok(asked.every((one) => one.effort === 'max' && one.skills?.[0] === 'three-d'));
});

test('a planning call that fails does not hold the build back', async () => {
  const { deps, calls } = world([pass], { plan: async () => { throw new Error('busy'); } });
  const done = await runBuild(newBuildSession('d2', 'Build a timer'), deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(calls, ['write:none', 'check']);
});

test('a large change to an existing project is planned with thinking before it is written; a small one is not', async () => {
  const about: unknown[] = [], asked: Array<{ mayPlan?: boolean; effort?: string; skills?: string[] }> = [];
  const session = () => ({ ...newBuildSession('big', 'Split the shop into modules'), base: { 'index.html': '<p>old</p>', 'script.js': 'let a' } });
  const plan: BuilderDeps['plan'] = async (_r, effort, _s, _h, given) => { about.push(effort, given?.files); return { plan: ['Move the cart', 'Join it again'], skills: ['frontend-testing'] }; };
  const large = world([pass], { plan, write: async (_r, _p, _e, _s, _b, more) => { asked.push(more as never); return more?.mayPlan ? { planFirst: true } : { 'script.js': 'new' }; } });
  const done = await runBuild(session(), large.deps);
  assert.equal(done.status, 'done');
  assert.deepEqual(about, ['high', { 'index.html': '<p>old</p>', 'script.js': 'let a' }]);
  assert.deepEqual(asked.map((one) => [Boolean(one.mayPlan), one.effort]), [[true, undefined], [false, 'high']]);
  assert.deepEqual(asked[1]!.skills, ['frontend-testing']);
  assert.equal(done.files['index.html'], '<p>old</p>');
  const small = world([pass], { write: async () => ({ 'script.js': 'let b' }) });
  await runBuild(session(), small.deps);
  assert.ok(!small.calls.some((call) => call.startsWith('plan')));
});

test('text that streams in piece by piece is drawn a few times a second, not once for every piece', async () => {
  let drawn = 0, last: BuildSession | undefined;
  const watch: NonNullable<BuilderDeps['watch']> = {};
  const { deps } = world([pass], {
    watch,
    onChange: (session) => { drawn++; last = session; },
    write: async () => {
      const before = drawn;
      for (let at = 0; at < 500; at++) watch.text?.('index.html', 'x');
      assert.ok(drawn - before <= 2, `${drawn - before} redraws for 500 pieces`);
      return { 'index.html': '<p>done</p>' };
    },
  });
  const done = await runBuild(newBuildSession('s-live', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.equal(last?.live, undefined);
});

test('a new build finished in a second pass tells what the second pass said of the whole', async () => {
  let pass_ = 0;
  const { deps } = world([pass], {
    write: async () => (++pass_ === 1
      ? { files: { 'index.html': '<p>a</p>' }, partial: true, report: 'Adding the missing pieces' }
      : { files: { 'script.js': 'ok' }, report: 'The whole tea shop site' }),
  });
  const done = await runBuild(newBuildSession('s-later', 'Build a tea shop page'), deps);
  assert.equal(done.report, 'The whole tea shop site');
});

test('a build that keeps finding something new is shown once the time for repairing is used up', async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  let found = 0;
  const { deps } = world([], { check: async () => { now += 5 * 60_000; return fail('Problem ' + ++found); } });
  const done = await runBuild(newBuildSession('late', 'Build'), deps);
  assert.equal(done.status, 'done');
  assert.ok(done.repairs <= 3, String(done.repairs));
  assert.equal(done.check!.unresolved, 1);
});
