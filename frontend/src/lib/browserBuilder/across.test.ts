import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBuildSession, runBuild, type BuilderDeps, type BuildSession, type Everywhere } from './loop';
import { backOnline, modelSteps } from './modelSteps';
import { createRunner, readNamed } from './runner';
import { saveSession } from './sessionStore';

const clean = { failures: [], checked: [], unchecked: [] };
const deps = (change: Partial<BuilderDeps>): BuilderDeps => ({ plan: async () => ['a'], write: async () => ({}), repair: async () => ({}), check: async () => ({ ...clean }), save: async () => {}, ...change });

test('a build that comes back after a reload writes only the shares it still lacks', async () => {
  const asked: string[][] = [];
  const start: BuildSession = { ...newBuildSession('i', 'r'), status: 'writing', plan: [{ id: 'step-0', title: 'a', status: 'active' }], parts: [['a.js', 'b.js'], ['c.js']], agreement: 'x', files: { 'a.js': 'done', 'c.js': 'done' } };
  const done = await runBuild(start, deps({ write: async (_r, _p, _e, _s, _b, more) => { asked.push(more!.part!.files); return { 'b.js': 'new' }; } }));
  assert.deepEqual(asked, [['b.js']]);
  assert.equal(done.status, 'done');
  assert.deepEqual([done.files['a.js'], done.files['b.js'], done.files['c.js']], ['done', 'new', 'done']);
});

test('shares written without the data asked for are all written again', async () => {
  let round = 0;
  const done = await runBuild({ ...newBuildSession('i', 'r'), status: 'writing', plan: [{ id: 'step-0', title: 'w', status: 'active' }], parts: [['a.js'], ['b.js']], agreement: 'x' }, deps({
    look: async () => { round++; return { files: {}, notes: 'Mug' }; },
    write: async (_r, _p, _e, _s, _b, more) => (more!.part!.first && !round ? { need: { read: [], search: [], web: [], app: ['stock'] } } : Object.fromEntries(more!.part!.files.map((path) => [path, 'round ' + round]))),
  }));
  assert.deepEqual([done.files['a.js'], done.files['b.js']], ['round 1', 'round 1']);
});

const rule: Everywhere = { renames: [['total', 'sum']], rewrites: [] };
const repository = (extra: Partial<BuildSession> = {}): BuildSession => ({ ...newBuildSession('i', 'rename it', { 'a.ts': 'total' }), repo: { name: 'o/r', branch: 'main', outline: '- far.ts' }, status: 'writing', plan: [{ id: 'step-0', title: 'a', status: 'active' }], ...extra });

test('a rule reaches the rest of the repository, and those files are part of the change but not shown to the model', async () => {
  const seen: string[][] = [], sent: Array<Record<string, string>> = [];
  let checks = 0;
  const done = await runBuild(repository(), deps({
    write: async () => ({ files: { 'a.ts': 'sum' }, everywhere: rule }),
    across: async (_change, _repo, shown, held) => { sent.push(held); assert.deepEqual(shown, ['a.ts']); return { before: { 'far.ts': held['far.ts'] ?? 'total' }, after: { 'far.ts': held['far.ts'] ? 'sum again' : 'sum' }, problems: [], notes: ['“total” also appears in x.ts'] }; },
    check: async () => (checks++ ? { ...clean } : { ...clean, failures: ['broken'] }),
    repair: async (_r, files) => { seen.push(Object.keys(files)); return { files: { 'a.ts': 'fixed' }, everywhere: rule }; },
  }));
  assert.equal(done.status, 'done');
  assert.deepEqual(seen, [['a.ts']]);
  assert.deepEqual(sent, [{}, { 'far.ts': 'sum', 'a.ts': 'sum' }], 'the second rule works on what the first left, in every file');
  assert.deepEqual([done.files['far.ts'], done.base!['far.ts'], done.files['a.ts']], ['sum again', 'total', 'fixed']);
  assert.match(done.check!.unchecked.join(), /1 more file of the repository: far\.ts[\s\S]*also appears in x\.ts/);
});

test('when the rest of the repository cannot be read the change is not called done', async () => {
  const told: string[] = [];
  const done = await runBuild(repository(), deps({
    write: async () => ({ files: { 'a.ts': 'sum' }, everywhere: rule }),
    across: async () => { throw new Error('GitHub did not answer'); },
    repair: async (_r, _f, failures) => { told.push(...failures); return {}; },
  }));
  assert.match(told[0]!, /not made in the rest of the repository: GitHub did not answer/);
  assert.equal(done.status, 'done');
});

test('a rule reaches the files of an attached project that the model was not shown', async () => {
  const project = (outline?: string) => repository({ repo: undefined, upload: { id: 'zip', name: 'shop.zip', outline } });
  const done = await runBuild(project('- far.ts'), deps({
    write: async () => ({ files: { 'a.ts': 'sum' }, everywhere: rule }),
    across: async (_change, repo, _shown, _held, _signal, upload) => { assert.deepEqual([repo, upload], [undefined, 'zip']); return { before: { 'far.ts': 'total' }, after: { 'far.ts': 'sum' }, problems: [], notes: [] }; },
  }));
  assert.equal(done.files['far.ts'], 'sum');
  assert.match(done.check!.unchecked.join(), /1 more file of the project: far\.ts/);

  // Shown whole: there is nothing else to change, and a rule that fits nothing is still told to the model.
  const told: string[] = [];
  await runBuild(project(), deps({
    write: async () => ({ files: { 'a.ts': 'sum' }, everywhere: { renames: [], rewrites: [{ search: 'log($A)', replace: 'x($A)', found: 0 }] } }),
    across: async () => assert.fail('no other files'), repair: async (_r, _f, failures) => { told.push(...failures); return {}; },
  }));
  assert.match(told[0]!, /fits nowhere in the project/);
});

test('a file changed only by a rule can still be opened by the model, as it is now', async () => {
  let writes = 0, given: Record<string, string> | undefined;
  await runBuild(repository({ base: { 'a.ts': 'x', 'far.ts': 'sum' }, far: ['far.ts'] }), deps({
    write: async (_r, _p, _e, _s, base) => { given = base; return writes++ ? { 'a.ts': 'y' } : { need: { read: ['far.ts'], search: [], web: [] } }; },
    look: async () => ({ files: { 'far.ts': 'total' }, notes: '' }),
  }));
  assert.deepEqual(given, { 'a.ts': 'x', 'far.ts': 'sum' });
});

test('a lost connection is waited out and asked again, and a provider’s own wait is kept', async () => {
  const waits: number[] = [];
  let calls = 0;
  const faults = [Object.assign(new Error('down'), { status: 0 }), Object.assign(new Error('busy'), { status: 429, data: { retryAfterMs: 5_000 } })];
  const steps = modelSteps(async () => { const fault = faults[calls++]; if (fault) throw fault; return { files: { 'a.js': '1' } }; }, () => 'id', false, async (ms) => { waits.push(ms); });
  assert.deepEqual(await steps.write('r', ['a'], 'none'), { 'a.js': '1' });
  assert.ok(waits[0]! < 2_000);
  assert.equal(waits[1], 5_000);
});

test('a wait too long to sit through, and a refusal, are told at once', async () => {
  for (const fault of [{ status: 429, data: { retryAfterMs: 600_000 } }, { status: 402 }, { status: 400 }]) {
    let calls = 0;
    const steps = modelSteps(async () => { calls++; throw Object.assign(new Error('no'), fault); }, () => 'id', false, async () => { assert.fail('it must not wait'); });
    await assert.rejects(steps.write('r', ['a'], 'none'), /no/);
    assert.equal(calls, 1);
  }
});

test('being offline ends when the connection is back or the person stops', async () => {
  const view = new EventTarget() as unknown as Window;
  let back = false;
  const waiting = backOnline(undefined, view, { onLine: false }).then(() => { back = true; });
  await Promise.resolve();
  assert.equal(back, false);
  view.dispatchEvent(new Event('online'));
  await waiting;
  const stop = new AbortController();
  const stopped = backOnline(stop.signal, view, { onLine: false });
  stop.abort();
  await stopped;
  await backOnline(undefined, view, { onLine: true });
});

test('files are read by name until none is left, however many fit in one answer', async () => {
  const asked: number[] = [];
  const names = Array.from({ length: 230 }, (_, i) => `f${i}`);
  const files = await readNamed([...names, 'gone'], async (wanted) => { asked.push(wanted.length); return { files: Object.fromEntries(wanted.filter((name) => name !== 'gone').slice(0, 60).map((name) => [name, name])) }; });
  assert.equal(Object.keys(files).length, 230);
  assert.ok(asked.length < 10, String(asked));
  assert.deepEqual(await readNamed(['gone'], async () => ({ files: {} })), {});
});

test('another person’s newer copy of a file changed only by a rule is a conflict, not lost', async () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } } as unknown as Storage;
  saveSession(store, 'one', { ...newBuildSession('p', 'r', { 'a.ts': 'x', 'deep/far.ts': 'total' }), status: 'done', files: { 'a.ts': 'x', 'deep/far.ts': 'sum' }, repo: { name: 'o/r', branch: 'main' } });
  let also: string[] | undefined;
  const runner = createRunner(() => store, async () => deps({}), async (_repo, names) => { also = names; return { files: { 'a.ts': 'x', 'deep/far.ts': 'total and theirs' } }; });
  runner.setOwner('one');
  const got = await runner.pull('p');
  assert.deepEqual(also, ['deep/far.ts']);
  assert.deepEqual(got!.conflicts, ['deep/far.ts']);
});
