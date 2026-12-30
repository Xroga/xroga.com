// Self-repair and getting faster, through the real agent loop with scripted model replies.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import type { LoopOptions } from '../loop';
import { MEMORY_TOOL } from '../memory';
import { toolsForRun } from '../tools';
import { HANG_MS } from '../unhung';
import type { RepairMap } from '../repair-memory';
import type { Way } from '../experience';
import { FakeHost, FakeLayer, failed, ok } from '../testing/fake-layer';

afterEach(async () => {
  vi.useRealTimers();
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const call = (name: string, input: unknown, id: string) => ({ name, input, id });
const done = (id = 'd') => ({ toolCalls: [call('done', { outcome: 'success', summary: 'All done.' }, id)] });

async function setup(script: ScriptedReply[], layer = new FakeLayer(), extra: Partial<LoopOptions> = {}, request = 'Do the task') {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: request }] } });
  const scripted = new ScriptedModel(script);
  const loop = new AgentLoop({
    conversationId: c.id,
    runId: 'r1',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 'sys',
    tools: toolsForRun({ disabled: ['hover'], vision: false, agentTools: [MEMORY_TOOL] }),
    layer,
    host: new FakeHost(),
    signal: new AbortController().signal,
    emit: () => undefined,
    turnCap: 100,
    ...extra,
  });
  return { c, loop, layer, scripted };
}

async function text(conversationId: string): Promise<string> {
  return JSON.stringify(await activeBranch(conversationId));
}

const repairStore = () => {
  const store = { map: {} as RepairMap, load: async () => structuredClone(store.map), save: async (m: RepairMap) => { store.map = structuredClone(m); } };
  return store;
};
const wayStore = () => {
  const store = { list: [] as Way[], load: async () => structuredClone(store.list), save: async (l: Way[]) => { store.list = structuredClone(l); } };
  return store;
};

describe('the loop repairs itself', () => {
  it('a tool that throws ends that call only: the task finishes', async () => {
    const { c, loop } = await setup(
      [{ toolCalls: [call('memory', { action: 'list' }, 'a')] }, { toolCalls: [call('click', { target: { ref: 'a1' } }, 'b')] }, done()],
      new FakeLayer(),
      { agentTool: async () => { throw new TypeError('Cannot read properties of undefined'); } },
    );
    expect(await loop.run()).toMatchObject({ status: 'done', outcome: 'success' });
    expect(await text(c.id)).toContain('error INTERNAL: memory broke inside the extension');
  });

  it('a tool that never answers is ended and the task goes on', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { c, loop } = await setup(
      [{ toolCalls: [call('memory', { action: 'list' }, 'a')] }, done()],
      new FakeLayer(),
      { agentTool: () => new Promise(() => undefined) },
    );
    const running = loop.run();
    let finished = false;
    void running.finally(() => { finished = true; });
    for (let i = 0; i < 400 && !finished; i++) { await vi.advanceTimersByTimeAsync(HANG_MS / 10); await new Promise(r => setTimeout(r, 5)); }
    expect(await running).toMatchObject({ status: 'done' });
    expect(await text(c.id)).toContain('gave no sign of life for 10 minutes');
  });

  it('asks a read that failed in passing once more, with no model turn; a change is never repeated', async () => {
    let reads = 0;
    let clicks = 0;
    const layer = new FakeLayer({
      read: async () => (++reads === 1 ? failed('TIMEOUT', 'slow') : ok('the page')),
      click: async () => { clicks++; return failed('TIMEOUT', 'slow'); },
    });
    const { c, loop } = await setup([{ toolCalls: [call('read', {}, 'a')] }, { toolCalls: [call('click', { target: { ref: 'a1' } }, 'b')] }, done()], layer);
    await loop.run();
    expect(reads).toBe(2);
    expect(clicks).toBe(1);
    expect(await text(c.id)).toContain('the page');
  });

  it('learns a way past a failure in one task and uses it in the next', async () => {
    const repair = repairStore();
    let covered = true;
    const layer = () => new FakeLayer({
      click: async () => (covered ? failed('OBSCURED', 'covered') : ok('clicked', { receipt: { effect: { verdict: 'changed' } } as never })),
      press: async () => { covered = false; return ok('pressed'); },
    });
    const click = (id: string) => ({ toolCalls: [call('click', { target: { ref: 'a1' } }, id)] });
    const first = await setup([click('a'), { toolCalls: [call('press', { keys: 'Escape' }, 'b')] }, click('c'), done()], layer(), { repair });
    await first.loop.run();
    expect(Object.values(repair.map)[0]!.fixes[0]).toMatchObject({ steps: 'press Escape', worked: 1 });

    covered = true;
    const second = await setup([click('a'), { toolCalls: [call('press', { keys: 'Escape' }, 'b')] }, click('c'), done('d2')], layer(), { repair });
    await second.loop.run();
    const seen = await text(second.c.id);
    expect(seen).toContain('Self-repair: click has failed like this before');
    expect(seen).toContain('press Escape');
  });

  it('remembers how a task was finished and offers it at the start of the next one like it', async () => {
    const experience = wayStore();
    const layer = () => new FakeLayer({ navigate: async () => ok('opened') });
    const request = 'collect the weekly sales figures from the dashboard';
    const first = await setup([{ toolCalls: [call('navigate', { url: 'https://dash.example/sales?key=s3cret' }, 'a')] }, done()], layer(), { experience }, request);
    await first.loop.run();
    await vi.waitFor(() => expect(experience.list).toHaveLength(1));
    expect(experience.list[0]!.steps).toEqual(['navigate dash.example/sales']);

    const second = await setup([done()], layer(), { experience }, 'collect this weeks sales figures from the dashboard');
    await second.loop.run();
    const seen = await text(second.c.id);
    expect(seen).toContain('Learned from earlier tasks');
    expect(seen).toContain('navigate dash.example/sales');
    expect(seen).not.toContain('s3cret');
  });

  it('adds a message sent mid-task to the task instead of replacing it', async () => {
    const queue: string[] = [];
    let loopRef!: AgentLoop;
    const layer = new FakeLayer({ read: async () => { queue.push('also save it as a file'); return ok('page'); } });
    const { c, loop, scripted } = await setup([{ toolCalls: [call('read', {}, 'a')] }, done()], layer, { takeSteering: () => queue.splice(0) } as Partial<LoopOptions>, 'summarise this page');
    loopRef = loop;
    loopRef.hasSteering = () => queue.length > 0;
    await loop.run();
    const seen = await text(c.id);
    expect(seen).toContain('it ADDS to the current task');
    expect(seen).toContain('also save it as a file');
    expect(JSON.stringify(scripted.calls.at(-1))).toContain('summarise this page');
  });
});
