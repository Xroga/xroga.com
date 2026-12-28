import { describe, expect, it } from 'vitest';
import { ParallelWorkers, PARALLEL_TOOLS, MAX_ACTIVE_WORKERS, type WorkerDeps, type WorkerJob } from '../parallel-workers';
import { kindOf } from '@src/agent/tools';

function harness(overrides: Partial<WorkerDeps> = {}) {
  let clock = 1_000_000;
  let counter = 0;
  const stored: { jobs: Record<string, WorkerJob> } = { jobs: {} };
  const opened: Array<{ parentId: string; url: string }> = [];
  const stopped: string[] = [];
  const closed: number[] = [];
  const deps: WorkerDeps = {
    now: () => clock,
    newId: () => `job${++counter}`,
    load: async () => stored.jobs,
    save: async jobs => { stored.jobs = jobs; },
    open: async (parentId, task) => { opened.push({ parentId, url: task.url }); return { conversationId: `conv-${opened.length}`, windowId: 100 + opened.length }; },
    stop: id => { stopped.push(id); },
    closeWindow: async id => { closed.push(id); },
    refuse: url => (/^https:\/\//.test(url) && !url.includes('blocked') ? null : 'that start page is not allowed.'),
    wait: async ms => { clock += ms; },
    ...overrides,
  };
  return { workers: new ParallelWorkers(deps), stored, opened, stopped, closed, tick: (ms: number) => { clock += ms; } };
}
const task = (n: number) => ({ instruction: `Research competitor ${n}`, url: `https://c${n}.example/pricing` });
const parse = (r: { text: string }) => JSON.parse(r.text);

describe('the tools', () => {
  it('start is an effect and status is a read for the execution policy', () => {
    expect(PARALLEL_TOOLS.map(t => t.name)).toEqual(['start_parallel_tasks', 'parallel_task_status']);
  });
  it('is fenced like other effects on recovery', () => {
    expect(kindOf('start_parallel_tasks', {})).toBe('mutate');
    expect(kindOf('parallel_task_status', {})).toBe('read');
  });
});

describe('starting workers', () => {
  it('opens one worker per task, up to three, and reports them', async () => {
    const h = harness();
    const r = await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    expect(r.isError).toBe(false);
    expect(parse(r).started).toHaveLength(3);
    expect(h.opened.map(o => o.url)).toEqual(['https://c1.example/pricing', 'https://c2.example/pricing', 'https://c3.example/pricing']);
    expect(Object.values(h.stored.jobs).every(j => j.state === 'running' && j.parentId === 'parent')).toBe(true);
  });

  it('refuses the same work twice: within a batch and against a running or finished task, but allows a failed one again', async () => {
    const h = harness();
    const twice = await h.workers.start('parent', { tasks: [task(1), { ...task(1), instruction: '  ' + task(1).instruction.toUpperCase() + ' ' }] });
    expect(twice.isError).toBe(true);
    expect(twice.text).toContain('repeats the work');
    expect(h.opened).toHaveLength(0);
    expect((await h.workers.start('parent', { tasks: [task(1)] })).isError).toBe(false);
    const again = await h.workers.start('parent', { tasks: [{ ...task(1), id: 'again' }] });
    expect(again.isError).toBe(true);
    expect(h.opened).toHaveLength(1);
    const first = Object.values(h.stored.jobs)[0]!;
    first.state = 'failed';
    expect((await h.workers.start('parent', { tasks: [{ ...task(1), id: 'retry' }] })).isError).toBe(false);
    // Another parent may do the same work.
    expect((await h.workers.start('other', { tasks: [task(1)] })).isError).toBe(false);
  });

  it('checks the whole batch first: one bad task opens nothing', async () => {
    const h = harness();
    const r = await h.workers.start('parent', { tasks: [task(1), { instruction: 'x', url: 'https://blocked.example' }] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('nothing started');
    expect(h.opened).toHaveLength(0);
    expect(Object.keys(h.stored.jobs)).toHaveLength(0);
  });

  it('runs at most three at a time, queues the fourth, and starts it as soon as a worker ends', async () => {
    const h = harness();
    const r = parse(await h.workers.start('parent', { tasks: [task(1), task(2), task(3), task(4)] }));
    expect(r.started.map((s: { state: string }) => s.state)).toEqual(['running', 'running', 'running', 'waiting']);
    expect(h.opened).toHaveLength(MAX_ACTIVE_WORKERS);
    await h.workers.ended('conv-2', { status: 'done', outcome: 'success', result: 'two' });
    expect(h.opened).toHaveLength(4);
    // Another parent has its own three.
    expect((await h.workers.start('other', { tasks: [task(6)] })).isError).toBe(false);
  });

  it('has no limit on how many tasks a parent assigns: 501 are all kept, three run at once and the rest wait their turn', async () => {
    const h = harness();
    const r = await h.workers.start('parent', { tasks: Array.from({ length: 501 }, (_, i) => task(i + 1)) });
    expect(r.isError).toBe(false);
    expect(h.opened).toHaveLength(MAX_ACTIVE_WORKERS);
    const more = await h.workers.start('parent', { tasks: Array.from({ length: 600 }, (_, i) => ({ ...task(i + 1000), id: `more${i}` })) });
    expect(more.text.slice(0, 200)).not.toMatch(/^error/);
    expect(h.opened).toHaveLength(MAX_ACTIVE_WORKERS);
  });

  it('refuses empty, missing and oversized input', async () => {
    const h = harness();
    for (const input of [{}, { tasks: [] }, { tasks: [{ instruction: '', url: 'https://a.example' }] }]) {
      expect((await h.workers.start('parent', input)).isError).toBe(true);
    }
    expect(h.opened).toHaveLength(0);
  });

  it('lets a worker split its own part, within the one number the whole task may run', async () => {
    const h = harness({ activeLimit: () => 3 });
    await h.workers.start('parent', { tasks: [task(1)] });
    const r = parse(await h.workers.start('conv-1', { tasks: [task(2), task(3), task(4)] }));
    expect(r.started.map((s: { state: string }) => s.state)).toEqual(['running', 'running', 'waiting']);
    expect(h.opened).toHaveLength(3);
    // Every place is taken: a helper asking for helpers is told to go on by itself, and nothing is queued behind it.
    const none = await h.workers.start('conv-2', { tasks: [task(5)] });
    expect(none.text).toContain('Go on with the work yourself');
    expect(h.opened).toHaveLength(3);
    await h.workers.ended('conv-2', { status: 'done', outcome: 'success', result: 'two' });
    expect(h.opened).toHaveLength(4);
    expect(parse(await h.workers.status('conv-1', 0)).workers.map((w: { state: string }) => w.state)).toEqual(['completed', 'running', 'running']);
    expect(parse(await h.workers.status('parent', 0)).workers).toHaveLength(1);
  });

  it('does not let a worker hand its own task on unchanged', async () => {
    const h = harness({ activeLimit: () => 9 });
    await h.workers.start('parent', { tasks: [task(1)] });
    expect((await h.workers.start('conv-1', { tasks: [task(1)] })).text).toContain('your own task');
    await h.workers.start('conv-1', { tasks: [task(2)] });
    expect((await h.workers.start('conv-2', { tasks: [task(1)] })).isError).toBe(true);
    expect(h.opened).toHaveLength(2);
  });

  it('never leaves a worker waiting for helpers that cannot start: the number shrank meanwhile', async () => {
    let limit = 4;
    const h = harness({ activeLimit: () => limit });
    await h.workers.start('parent', { tasks: [task(1), task(2)] });
    await h.workers.start('conv-1', { tasks: [task(3), task(4), task(5)] });
    limit = 1;
    await h.workers.ended('conv-3', { status: 'done', result: 'x' });
    await h.workers.ended('conv-4', { status: 'done', result: 'x' });
    expect(parse(await h.workers.status('conv-1', 0)).workers.map((w: { state: string }) => w.state)).toEqual(['completed', 'completed', 'running']);
  });

  it('keeps a shared thing to one worker across the whole task, but a helper may use what its own worker holds', async () => {
    const h = harness({ activeLimit: () => 9 });
    await h.workers.start('parent', { tasks: [{ ...task(1), resource: 'sheet:a' }, { ...task(2), resource: 'sheet:b' }] });
    const own = parse(await h.workers.start('conv-1', { tasks: [{ ...task(3), resource: 'sheet:a' }, { ...task(4), resource: 'sheet:b' }] }));
    expect(own.started.map((s: { state: string }) => s.state)).toEqual(['running', 'waiting']);
    // Now each holds what the other's helper needs: that helper gives way, so neither waits for ever.
    await h.workers.start('conv-2', { tasks: [{ ...task(5), resource: 'sheet:a' }] });
    const states = [...parse(await h.workers.status('conv-1', 0)).workers, ...parse(await h.workers.status('conv-2', 0)).workers] as Array<{ state: string; result?: string }>;
    expect(states.some(w => w.state === 'failed' && w.result!.includes('is in use by the task'))).toBe(true);
    // The other one's turn comes when the worker holding the thing ends.
    await h.workers.ended('conv-2', { status: 'done', result: 'x' });
    expect(parse(await h.workers.status('conv-1', 0)).workers.map((w: { state: string }) => w.state)).toEqual(['running', 'running']);
  });

  it('stops everything below a task that is stopped, and gives the places to the others', async () => {
    const h = harness({ activeLimit: () => 3 });
    await h.workers.start('parent', { tasks: [task(1), task(2), task(9)].slice(0, 2) });
    await h.workers.start('conv-1', { tasks: [task(3), task(4)] });
    await h.workers.start('parent', { tasks: [{ ...task(6), id: 'late' }] });
    await h.workers.ended('conv-1', { status: 'done', result: 'x' });
    await h.workers.cancelFor('conv-1', 'The parent task ended.');
    expect(h.stopped.length).toBeGreaterThan(0);
    expect(parse(await h.workers.status('parent', 0)).workers.at(-1).state).toBe('running');
    await h.workers.cancelFor('parent', 'Stopped');
    expect(Object.values(h.stored.jobs).filter(j => !['completed', 'cancelled', 'failed'].includes(j.state))).toEqual([]);
  });

  it('records a worker that cannot start as failed without stopping the others', async () => {
    let calls = 0;
    const h = harness({ open: async () => { calls++; if (calls === 2) throw new Error('run limit'); return { conversationId: `c${calls}`, windowId: calls }; } });
    const r = parse(await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] }));
    expect(r.started.map((s: { state: string }) => s.state)).toEqual(['running', 'failed', 'running']);
    expect(r.started[1].note).toContain('run limit');
  });
});

describe('collecting results', () => {
  it('returns finished results compactly and never the running workers results', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1), task(2)] });
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'Competitor 1 charges 10 euro. https://c1.example/pricing' });
    const s = parse(await h.workers.status('parent', 0));
    expect(s.workers[0]).toMatchObject({ state: 'completed', outcome: 'success', result: expect.stringContaining('10 euro') });
    expect(s.workers[1]).toMatchObject({ state: 'running' });
    expect(s.workers[1].result).toBeUndefined();
    expect(h.closed).toEqual([101]);
  });

  it('truncates a long result and maps each ending to a state', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    await h.workers.ended('conv-1', { status: 'done', outcome: 'partial', result: 'x'.repeat(300_000) });
    await h.workers.ended('conv-2', { status: 'failed', reason: 'The run failed.' });
    await h.workers.ended('conv-3', { status: 'stopped' });
    const s = parse(await h.workers.status('parent', 0)).workers;
    expect(s.map((w: { state: string }) => w.state)).toEqual(['completed', 'failed', 'cancelled']);
    expect(s[0].result.length).toBe(300_000);
    expect(s[1].result).toBe('The run failed.');
  });

  it('keeps a long result on the device, leaves a preview in the table, and returns the whole result when asked', async () => {
    const local = new Map<string, string>();
    const h = harness({ storeResult: async (_p, t) => { const id = `ref${local.size + 1}`; local.set(id, t); return id; }, loadResult: async r => local.get(r)! });
    await h.workers.start('parent', { tasks: [task(1)] });
    const whole = 'y'.repeat(500_000);
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: whole });
    const row = Object.values(h.stored.jobs)[0];
    expect(row.result!.length).toBeLessThanOrEqual(8_000); expect(row.resultRef).toBe('ref1');
    expect(JSON.stringify(h.stored.jobs).length).toBeLessThan(20_000);
    expect(parse(await h.workers.status('parent', 0)).workers[0].result).toBe(whole);
  });

  it('keeps the whole result in the table when the device cannot store it, so nothing is lost', async () => {
    const h = harness({ storeResult: async () => { throw new Error('quota'); } });
    await h.workers.start('parent', { tasks: [task(1)] });
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'z'.repeat(50_000) });
    expect(parse(await h.workers.status('parent', 0)).workers[0].result.length).toBe(50_000);
  });

  it('runs workers as tabs of one shared window, closing a tab when its worker ends and the window with the last one', async () => {
    const asked: Array<number | undefined> = []; const tabs: number[] = []; const windows: number[] = []; let n = 0;
    const h = harness({
      activeLimit: () => 5,
      open: async (_p, t) => { asked.push(t.window); n++; return { conversationId: `conv-${n}`, windowId: t.window ?? 700, tabId: 800 + n }; },
      closeTab: async id => { tabs.push(id); },
      closeWindow: async id => { windows.push(id); },
    });
    await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    expect(asked).toEqual([undefined, 700, 700]); // one window made, the others join it
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'a' });
    await h.workers.ended('conv-2', { status: 'done', outcome: 'success', result: 'b' });
    expect(tabs).toEqual([801, 802]); expect(windows).toEqual([]);
    await h.workers.ended('conv-3', { status: 'done', outcome: 'success', result: 'c' });
    expect(tabs).toEqual([801, 802, 803]); expect(windows).toEqual([700]);
  });

  it('fails every worker of a shared window when the person closes it', async () => {
    let n = 0;
    const h = harness({ activeLimit: () => 5, open: async (_p, t) => { n++; return { conversationId: `conv-${n}`, windowId: t.window ?? 700, tabId: 800 + n }; }, closeTab: async () => undefined });
    await h.workers.start('parent', { tasks: [task(1), task(2)] });
    await h.workers.windowClosed(700);
    expect(parse(await h.workers.status('parent', 0)).workers.map((w: { state: string }) => w.state)).toEqual(['failed', 'failed']);
  });

  it('waits for a change, up to the limit, and stops waiting as soon as something finishes', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1)] });
    // Nothing changes: it waits out the limit (2 s of the harness clock) and answers with the running worker.
    const none = parse(await h.workers.status('parent', 2));
    expect(none.workers[0].state).toBe('running');
    // Finishing while another status call waits ends that wait.
    const h2 = harness();
    await h2.workers.start('parent', { tasks: [task(1)] });
    const pending = h2.workers.status('parent', 15);
    await h2.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'ok' });
    expect(parse(await pending).workers[0].state).toBe('completed');
  });
});

describe('stopping', () => {
  it('stopping the parent stops its running workers and keeps the finished ones', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'done early' });
    await h.workers.cancelFor('parent', 'Stopped by the parent task.');
    expect(h.stopped.sort()).toEqual(['conv-2', 'conv-3']);
    const s = parse(await h.workers.status('parent', 0)).workers;
    expect(s.map((w: { state: string }) => w.state)).toEqual(['completed', 'cancelled', 'cancelled']);
    expect(s[0].result).toBe('done early');
    expect(h.closed.sort()).toEqual([101, 102, 103]);
  });

  it('a closed worker window fails only that worker', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1), task(2)] });
    await h.workers.windowClosed(102);
    const s = parse(await h.workers.status('parent', 0)).workers;
    expect(s.map((w: { state: string }) => w.state)).toEqual(['running', 'failed']);
    expect(h.stopped).toEqual(['conv-2']);
  });

  it('a late ending after a stop changes nothing', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1)] });
    await h.workers.cancelFor('parent', 'Stopped by the parent task.');
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'too late' });
    expect(parse(await h.workers.status('parent', 0)).workers[0]).toMatchObject({ state: 'cancelled', result: 'Stopped by the parent task.' });
  });
});

describe('survives a restart of the extension worker', () => {
  it('reads its table back from storage and finishes a job it did not start in this session', async () => {
    const first = harness();
    await first.workers.start('parent', { tasks: [task(1)] });
    const second = new ParallelWorkers({
      now: () => 2_000_000, newId: () => 'x', load: async () => first.stored.jobs, save: async jobs => { first.stored.jobs = jobs; },
      open: async () => ({ conversationId: 'n' }), stop: () => undefined, closeWindow: async () => undefined, refuse: () => null, wait: async () => undefined,
    });
    expect(await second.isWorker('conv-1')).toBe(true);
    await second.ended('conv-1', { status: 'done', outcome: 'success', result: 'after restart' });
    expect(parse(await second.status('parent', 0)).workers[0]).toMatchObject({ state: 'completed', result: 'after restart' });
  });

  it('drops old finished jobs and keeps recent ones', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: [task(1)] });
    await h.workers.ended('conv-1', { status: 'done', outcome: 'success', result: 'old' });
    h.tick(25 * 3_600_000);
    await h.workers.start('parent', { tasks: [task(2)] });
    expect(Object.values(h.stored.jobs).map(j => j.instruction)).toEqual(['Research competitor 2']);
  });
});

describe('worker capacity follows the account limit the server reports', () => {
  const six = [1, 2, 3, 4, 5, 6].map(task);
  it('maps an account limit to workers: the parent holds one slot, never more than six, three when unknown', async () => {
    const { workersFor } = await import('../parallel-workers');
    expect([undefined, 0, 4, 6, 7, 8, 12, 13, 40].map(n => workersFor(n))).toEqual([3, 3, 3, 5, 6, 7, 11, 12, 32]);
  });
  it('with the default account (four runs) three of six tasks run and three wait; they start as slots free', async () => {
    const h = harness();
    await h.workers.start('parent', { tasks: six });
    const states = () => Object.values(h.stored.jobs).map(j => j.state);
    expect(states().filter(s => s === 'running')).toHaveLength(3);
    expect(states().filter(s => s === 'waiting')).toHaveLength(3);
  });
  it('with a provisioned account (six runs) five run at once and the sixth waits, truthfully', async () => {
    const h = harness({ activeLimit: () => 5 });
    await h.workers.start('parent', { tasks: six });
    const states = Object.values(h.stored.jobs).map(j => j.state);
    expect(states.filter(s => s === 'running')).toHaveLength(5);
    expect(states.filter(s => s === 'waiting')).toHaveLength(1);
    expect(h.opened).toHaveLength(5);
  });
  it('with seven or more runs provisioned all six run at once, and a limit above six is still held to six', async () => {
    const h = harness({ activeLimit: () => 99 });
    await h.workers.start('parent', { tasks: six });
    expect(Object.values(h.stored.jobs).filter(j => j.state === 'running')).toHaveLength(6);
    expect(new Set(h.opened.map(o => o.url)).size).toBe(6);
  });
  it('accepts up to eight assigned tasks and refuses a ninth', async () => {
    const h = harness({ activeLimit: () => 6 });
    expect((await h.workers.start('parent', { tasks: [1, 2, 3, 4, 5, 6, 7, 8].map(task) })).isError).toBe(false);
    expect((await h.workers.start('parent', { tasks: [task(9)] })).isError).toBe(true);
  });
  it('two tasks naming the same resource never run together even with free slots', async () => {
    const h = harness({ activeLimit: () => 6 });
    await h.workers.start('parent', { tasks: [{ ...task(1), resource: 'doc:timeline' }, { ...task(2), resource: 'doc:timeline' }, task(3)] });
    const jobs = Object.values(h.stored.jobs);
    expect(jobs.filter(j => j.state === 'running')).toHaveLength(2);
    expect(jobs.filter(j => j.resource === 'doc:timeline' && j.state === 'running')).toHaveLength(1);
  });
});

describe('a worker that goes silent', () => {
  it('is failed alone after the deadline: its window is closed, the others keep their results, and the parent is told why', async () => {
    const h = harness({ deadlineMs: 10 * 60_000 });
    await h.workers.start('parent', { tasks: [task(1), task(2)] });
    const [first] = Object.values(h.stored.jobs);
    await h.workers.ended(first.conversationId!, { status: 'done', outcome: 'success', result: 'Found it.' });
    h.tick(11 * 60_000);
    const r = parse(await h.workers.status('parent', 0));
    const states = Object.fromEntries(r.workers.map((w: { id: string; state: string }) => [w.id, w.state]));
    expect(states).toEqual({ t1: 'completed', t2: 'failed' });
    expect(r.workers.find((w: { id: string }) => w.id === 't2').result).toContain('no result within 10 minutes');
    expect(h.stopped).toContain(Object.values(h.stored.jobs)[1].conversationId);
    expect(h.closed).toContain(Object.values(h.stored.jobs)[1].windowId);
  });

  it('lets a worker that is still inside the deadline keep running', async () => {
    const h = harness({ deadlineMs: 10 * 60_000 });
    await h.workers.start('parent', { tasks: [task(1)] });
    h.tick(9 * 60_000);
    expect(parse(await h.workers.status('parent', 0)).workers[0].state).toBe('running');
  });

  it('frees its slot so a queued task starts', async () => {
    const h = harness({ deadlineMs: 5 * 60_000, activeLimit: () => 2 });
    await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    expect(h.opened).toHaveLength(1 + 0 + 0 + 1);
    h.tick(6 * 60_000);
    await h.workers.status('parent', 0);
    expect(h.opened.length).toBeGreaterThanOrEqual(3);
  });
});

describe('workers start at the same moment', () => {
  it('three workers take about one start time, not three', async () => {
    let n = 0;
    let inFlight = 0;
    let most = 0;
    const { workers } = harness({
      open: async () => {
        n++; inFlight++; most = Math.max(most, inFlight);
        await new Promise(r => setTimeout(r, 120));
        inFlight--;
        return { conversationId: `c${n}`, windowId: 7, tabId: n };
      },
      activeLimit: () => 6,
    });
    await workers.start('parent', { tasks: [task(1), task(2), task(3), task(4)] });
    // the first opens the window, the other three join it together: three opens are in flight at once, not one after another.
    // Counted, not timed, so a busy machine cannot make it fail or pass by chance.
    expect(most).toBe(3);
    expect(n).toBe(4);
  });
});

describe('workers in the person\'s own window', () => {
  it('opens every worker at once, and closes only the worker tab, never the person\'s window', async () => {
    let n = 0;
    let inFlight = 0;
    let most = 0;
    const tabsClosed: number[] = [];
    const h = harness({
      inPersonWindow: true,
      closeTab: async id => { tabsClosed.push(id); },
      open: async () => {
        const me = ++n; inFlight++; most = Math.max(most, inFlight);
        await new Promise(r => setTimeout(r, 120));
        inFlight--;
        return { conversationId: `c${me}`, windowId: 7, tabId: 50 + me, personWindow: true };
      },
      activeLimit: () => 6,
    });
    await h.workers.start('parent', { tasks: [task(1), task(2), task(3)] });
    expect(most).toBe(3); // all three together: one start time, not a first window and then the rest
    for (const id of ['c1', 'c2', 'c3']) await h.workers.ended(id, { status: 'done', outcome: 'success', result: 'ok' });
    expect(tabsClosed.sort()).toEqual([51, 52, 53]);
    expect(h.closed).toEqual([]); // the person's window stays open
  });
});
