import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookups, newBuildSession, runBuild, type BuilderDeps, type Need } from './loop';
import { modelSteps, storedStepIds, type SendStep, type StepTurn } from './modelSteps';

const clean = { failures: [], checked: [], unchecked: [] };
const deps = (change: Partial<BuilderDeps>): BuilderDeps => ({ plan: async () => ['a'], write: async () => ({}), repair: async () => ({}), check: async () => ({ ...clean }), save: async () => {}, ...change });
const failed = (status: number) => Object.assign(new Error('x'), { status });
const store = () => { const held = new Map<string, string>(); return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value), removeItem: (key: string) => void held.delete(key), size: () => held.size }; };
const steps = (send: SendStep, ids?: Parameters<typeof modelSteps>[7]) => modelSteps(send, undefined, false, async () => {}, {}, undefined, undefined, ids);

test('a step whose connection was lost is asked for again as the same step; a refusal is a new one', async () => {
  const turns: StepTurn[] = [], replies: unknown[] = [failed(0), failed(502), failed(429)];
  const seen: string[] = [];
  const { plan } = steps(async (body, _signal, _alive, turn) => { turns.push(turn!); seen.push(String(body.attempt)); if (turns.length < 3) throw replies[turns.length - 1]; return { plan: ['done'] }; });
  assert.deepEqual(await plan('r', 'none'), ['done']);
  assert.deepEqual(turns.map((turn) => turn.rejoin), [false, true, true]);
  assert.equal(new Set(turns.map((turn) => turn.id)).size, 1);
  assert.equal(new Set(seen).size, 3, 'each try still has its own accounting id');
  turns.length = 0;
  const busy = steps(async (_body, _signal, _alive, turn) => { turns.push(turn!); if (turns.length < 2) throw failed(429); return { plan: ['done'] }; });
  await busy.plan('r', 'none');
  assert.deepEqual(turns.map((turn) => turn.rejoin), [false, false]);
  assert.notEqual(turns[0]!.id, turns[1]!.id);
});

test('a reloaded page joins the step it left, without the files that were attached, and then forgets it', async () => {
  const kept = store(), turns: StepTurn[] = [], gone = new AbortController();
  const open = () => storedStepIds(() => kept, 'build');
  const first = modelSteps((_body, _signal, _alive, turn) => { turns.push(turn!); return new Promise((_, fail) => gone.signal.addEventListener('abort', () => fail(new Error('gone')))); }, undefined, false, undefined, { attachments: [{ url: 'data:a' }] }, undefined, undefined, open());
  const left = first.write('r', ['a'], 'none', gone.signal).catch(() => {});
  const after = steps(async (_body, _signal, _alive, turn) => { turns.push(turn!); return { files: { 'a.js': '1' } }; }, open());
  assert.deepEqual(await after.write('r', ['a'], 'none'), { 'a.js': '1' });
  assert.equal(turns[1]!.id, turns[0]!.id);
  assert.equal(turns[1]!.rejoin, true);
  assert.equal(kept.size(), 0);
  // The same request asked again on purpose is new work.
  await after.write('r', ['a'], 'none');
  assert.equal(turns[2]!.rejoin, false);
  assert.notEqual(turns[2]!.id, turns[0]!.id);
  gone.abort();
  await left;
});

test('Stop tells the server which step to end, and an id taken by other work is left', async () => {
  const stopped: string[] = [], turns: StepTurn[] = [], stop = new AbortController();
  const send: SendStep = Object.assign((_body: Record<string, unknown>, signal?: AbortSignal, _alive?: () => void, turn?: StepTurn) => { turns.push(turn!); return new Promise((_, fail) => signal!.addEventListener('abort', () => fail(new Error('aborted')))); }, { stop: (id: string) => void stopped.push(id) });
  const going = steps(send).plan('r', 'none', stop.signal);
  stop.abort();
  await assert.rejects(going);
  assert.deepEqual(stopped, [turns[0]!.id]);
  let id = 'taken-by-other';
  turns.length = 0;
  await steps(async (_body, _signal, _alive, turn) => { turns.push(turn!); if (turn!.rejoin) throw failed(409); return { plan: ['a'] }; }, { get: () => id, set: (_step, next) => { id = next ?? ''; } }).plan('r', 'none');
  assert.equal(turns.length, 2);
  assert.notEqual(turns[1]!.id, 'taken-by-other');
});

test('a share that failed is asked again at once, not after the slowest one', async () => {
  const order: string[] = [];
  let release = () => {};
  const slow = new Promise<void>((done) => { release = done; });
  let tried = 0;
  const done = await runBuild({ ...newBuildSession('i', 'r'), status: 'writing', plan: [{ id: 'step-0', title: 'w', status: 'active' }], parts: [['a.js'], ['b.js']], agreement: 'x' }, deps({
    write: async (_r, _p, _e, _s, _b, more) => {
      const [path] = more!.part!.files;
      if (path === 'a.js') { await slow; order.push('a.js'); return { 'a.js': '1' }; }
      if (!tried++) throw failed(500);
      order.push('b.js');
      release();
      return { 'b.js': '2' };
    },
  }));
  assert.deepEqual(order, ['b.js', 'a.js']);
  assert.deepEqual(done.files, { 'a.js': '1', 'b.js': '2' });
});

test('shares that would be thrown away stop when one of them asks for data', async () => {
  let stopped = false, looked = false;
  const done = await runBuild({ ...newBuildSession('i', 'r'), status: 'writing', plan: [{ id: 'step-0', title: 'w', status: 'active' }], parts: [['a.js'], ['b.js']], agreement: 'x' }, deps({
    look: async () => { looked = true; return { files: {}, notes: 'Mug' }; },
    write: async (_r, _p, _e, signal, _b, more) => {
      const [path] = more!.part!.files;
      if (looked) return { [path!]: 'with data' };
      if (more!.part!.first) return { need: { read: [], search: [], web: [], app: ['stock'] } };
      return new Promise((_, fail) => signal!.addEventListener('abort', () => { stopped = true; fail(new Error('stopped')); }));
    },
  }));
  assert.equal(stopped, true);
  assert.deepEqual(done.files, { 'a.js': 'with data', 'b.js': 'with data' });
});

test('what one lookup has no room for is looked up at once, and earlier findings stay', async () => {
  const asked: Need[] = [], notes: Array<string | undefined> = [];
  let writes = 0;
  const done = await runBuild(newBuildSession('i', 'r', { 'a.js': '1' }), deps({
    look: async (need) => { asked.push(need); return { files: {}, notes: `found ${[...need.web, ...(need.database ?? [])].join(' ')}` }; },
    write: async (_r, _p, _e, _s, _b, more) => {
      notes.push(more?.notes);
      if (!writes++) return { need: { read: [], search: [], web: ['w1'], over: ['web: w2', 'database: tables', 'web: W1 '] } };
      if (writes === 2) return { need: { read: [], search: [], web: ['w3', ' w1'] } };
      if (writes === 3) return { need: { read: [], search: [], web: ['w1'] } };
      return { 'a.js': '2' };
    },
  }));
  assert.deepEqual(asked.map((need) => [need.web, need.database]), [[['w1', 'w2'], ['tables']], [['w3'], undefined]]);
  assert.match(notes[2]!, /found w1 w2 tables[\s\S]*found w3/);
  assert.match(notes[3]!, /already shown here/);
  assert.equal(done.status, 'done');
  assert.equal(done.notes, undefined);
  assert.equal(done.looked, undefined);
});

test('a lookup that failed may be asked for again, and asking for ever for the same thing ends', async () => {
  const again: Need = { read: ['gone.ts'], search: [], web: ['w'] };
  assert.equal(lookups({ read: Array.from({ length: 101 }, (_, i) => `f${i}`), search: [], web: [] }).length, 2);
  let looks = 0;
  const done = await runBuild(newBuildSession('i', 'r', { 'a.js': '1' }), deps({
    look: async () => { looks++; return { files: {}, notes: 'The web search for “w” did not work, so nothing is known from it.' }; },
    write: async () => ({ need: again }),
  }));
  assert.equal(looks, 2);
  assert.equal(done.status, 'needs_reader');
});
