import { putBlob } from '@src/store/conversations';
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import type { EntryOf } from '@src/store/types';
import { AgentLoop } from '../loop';
import type { LoopOptions } from '../loop';
import { MEMORY_TOOL } from '../memory';
import type { Result } from '../../browser-control';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer, failed, ok, receipt } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function setup(script: ScriptedReply[], layer = new FakeLayer(), extra: Partial<LoopOptions> = {}) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, {
    type: 'message',
    message: { role: 'user', parts: [{ type: 'text', text: 'Do the task' }] },
  });
  const scripted = new ScriptedModel(script);
  const loop = new AgentLoop({
    conversationId: c.id,
    runId: 'r1',
    model: {
      ref: { providerId: 'p', model: 'm' },
      chat: scripted.chat(),
      profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }),
      reasoning: 'none',
    },
    system: 'sys',
    tools: toolsForRun({ disabled: ['hover'], vision: false }),
    layer,
    host: new FakeHost(),
    signal: new AbortController().signal,
    emit: () => undefined,
    turnCap: 100,
    ...extra,
  });
  return { c, loop, layer, scripted };
}

async function results(conversationId: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const e of await activeBranch(conversationId)) {
    if (e.type !== 'message' || e.message.role !== 'tool') continue;
    for (const p of e.message.parts) if (p.type === 'tool-result') out[p.toolCallId] = p.text;
  }
  return out;
}

const call = (name: string, input: unknown, id: string) => ({ name, input, id });
const done = (id = 'd') => ({ toolCalls: [call('done', { outcome: 'success', summary: 'All done.' }, id)] });

describe('the loop', () => {
  it('runs a reply’s calls, gives every call a result, and ends with done and its summary', async () => {
    const { c, loop, layer } = await setup([
      { toolCalls: [call('snapshot', {}, 'a'), call('click', { target: { ref: 'a1' } }, 'b')] },
      done(),
    ]);
    const end = await loop.run();
    expect(end).toMatchObject({ status: 'done', outcome: 'success', summary: 'All done.', turns: 2 });
    // Mutations get observe: 'diff'; the model never sets it.
    expect(layer.calls.map(x => [x.tool, x.args.observe])).toEqual([
      ['snapshot', undefined],
      ['click', 'diff'],
    ]);
    const branch = await activeBranch(c.id);
    // An intent for each call, before its result.
    const order = branch.map(e =>
      e.type === 'intent'
        ? `intent ${e.toolCallId}`
        : e.type === 'message'
          ? e.appOwned?.kind === 'header'
            ? 'header'
            : e.message.role
          : e.type,
    );
    expect(order).toEqual([
      'user',
      'header',
      'assistant',
      'intent a',
      'tool',
      'intent b',
      'tool',
      'header',
      'assistant',
      'intent d',
      'tool',
      'assistant',
    ]);
    const last = branch.at(-1) as EntryOf<'message'>;
    expect(last.message.parts[0]).toEqual({ type: 'text', text: 'All done.' });
  });

  it('stores when the run began with each reply, for the activity block', async () => {
    const startedAt = '2026-10-08T10:00:00.000Z';
    const { c, loop } = await setup([{ toolCalls: [call('snapshot', {}, 'a')] }, done()], new FakeLayer(), {
      startedAt,
    });
    await loop.run();
    const replies = (await activeBranch(c.id)).filter(
      (e): e is EntryOf<'message'> => e.type === 'message' && e.message.role === 'assistant',
    );
    // The two model replies; done's summary after them is the run's last entry and carries no meta.
    expect(replies.map(e => e.meta?.runStartedAt)).toEqual([startedAt, startedAt, undefined]);
  });

  it('runs consecutive reads in parallel and mutations in order', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const slowRead = async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(r => setTimeout(r, 20));
      inFlight--;
      return ok('read');
    };
    const layer = new FakeLayer({ find: slowRead, read: slowRead, snapshot: slowRead });
    const { loop } = await setup(
      [
        {
          toolCalls: [
            call('snapshot', {}, 'a'),
            call('find', { name: 'x' }, 'b'),
            call('read', {}, 'c'),
            call('click', { target: { ref: 'a1' } }, 'd'),
            call('click', { target: { ref: 'a2' } }, 'e'),
          ],
        },
        done(),
      ],
      layer,
    );
    await loop.run();
    expect(maxInFlight).toBe(3);
    expect(layer.calls.filter(x => x.tool === 'click').map(x => (x.args.target as { ref: string }).ref)).toEqual([
      'a1',
      'a2',
    ]);
  });

  it.each([
    ['a navigation', ok('nav', { receipt: receipt({ navigation: { url: 'https://x/', kind: 'new-document' } }) })],
    ['a new tab', ok('tab', { receipt: receipt({ newTab: { tabId: 2, url: '' } }) })],
    ['an error', failed('NOT_VISIBLE')],
    ['a pending dialog', ok('d', { receipt: receipt(), pending: [{ kind: 'dialog', detail: 'alert «x»' }] })],
    ['a write card', ok('w', { receipt: receipt({ sensitive: 'submit', confirmedByUser: true, allowedBy: 'user' }) })],
    ['no effect', ok('n', { receipt: receipt({ effect: { verdict: 'none', signals: [] } }) })],
  ])('stops the batch after %s', async (_name, first) => {
    const layer = new FakeLayer({ click: (_a, n) => (n === 0 ? first : ok('second')) });
    const { c, loop } = await setup(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')] },
        done(),
      ],
      layer,
    );
    await loop.run();
    expect(layer.calls.filter(x => x.tool === 'click')).toHaveLength(1);
    expect((await results(c.id)).b).toMatch(/^skipped: the page changed/);
  });

  it('goes on after no effect when the postcondition was met', async () => {
    const met = ok('m', {
      receipt: receipt({ effect: { verdict: 'none', signals: [] }, postcondition: { status: 'met' } }),
    });
    const layer = new FakeLayer({ click: () => met });
    const { loop } = await setup(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')] },
        done(),
      ],
      layer,
    );
    await loop.run();
    expect(layer.calls.filter(x => x.tool === 'click')).toHaveLength(2);
  });

  it('skips a later call whose target the diff removed', async () => {
    const removed = ok('r', {
      receipt: receipt(),
      page: {
        tabId: 1,
        url: 'u',
        title: 't',
        rev: 4,
        changed: 'diff',
        diff: { since: 3, ops: [2, { remove: '[a2] button "Delete"' }] },
      },
    });
    const layer = new FakeLayer({ click: () => removed });
    const { c, loop } = await setup(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')] },
        done(),
      ],
      layer,
    );
    await loop.run();
    expect(layer.calls).toHaveLength(1);
    expect((await results(c.id)).b).toMatch(/^skipped/);
  });

  it('skips calls after a control call', async () => {
    const { c, loop, layer } = await setup([
      {
        toolCalls: [
          call('done', { outcome: 'success', summary: 's' }, 'a'),
          call('click', { target: { ref: 'a1' } }, 'b'),
        ],
      },
    ]);
    const end = await loop.run();
    expect(end.status).toBe('done');
    expect(layer.calls).toHaveLength(0);
    expect((await results(c.id)).b).toMatch(/^skipped: `done` and `ask_user` end a reply/);
  });

  it('fails every call of a reply cut by the output limit', async () => {
    const { c, loop, layer } = await setup([
      { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a')], finish: 'length' },
      done(),
    ]);
    await loop.run();
    expect(layer.calls).toHaveLength(0);
    expect((await results(c.id)).a).toMatch(/cut off by the output limit/);
  });

  it('runs the complete calls of a cut reply and fails only the last one', async () => {
    const { c, loop, layer } = await setup([
      { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')], finish: 'length' },
      done(),
    ]);
    await loop.run();
    expect(layer.calls).toHaveLength(1);
    const r = await results(c.id);
    expect(r.a).not.toMatch(/cut off/);
    expect(r.b).toMatch(/cut off by the output limit/);
  });

  it('asks a text answer cut off by the output limit to go on, and never calls it finished', async () => {
    const { loop } = await setup([
      { text: 'The first half of', finish: 'length' },
      { text: ' the answer.' },
    ]);
    const end = await loop.run();
    expect(end).toMatchObject({ status: 'done', outcome: 'success', turns: 2 });
  });

  it('holds back the same submitted form once, and sends it when asked again', async () => {
    const form = (id: string) => call('fill_form', { fields: [{ target: { ref: 'a1' }, value: 'Grace' }, { target: { ref: 'a2' }, value: 'g@example.test' }], submit: { ref: 'a3' } }, id);
    const { c, loop, layer } = await setup([{ toolCalls: [form('a')] }, { toolCalls: [form('b')] }, { toolCalls: [form('c')] }, done()]);
    await loop.run();
    expect(layer.calls).toHaveLength(2);
    expect((await results(c.id)).b).toMatch(/already submitted/);
  });

  it('ends a run that is stopped while a tool never returns', async () => {
    const abort = new AbortController();
    const layer = new FakeLayer();
    layer.call = () => {
      setTimeout(() => abort.abort(), 20);
      return new Promise<never>(() => undefined);
    };
    const { loop } = await setup([{ toolCalls: [call('click', { target: { ref: 'a1' } }, 'a')] }, done()], layer, { signal: abort.signal });
    const end = await loop.run();
    expect(end.status).not.toBe('done');
  }, 4000);

  it('runs clicks on different tabs together and clicks on one tab in order', async () => {
    let inFlight = 0;
    let most = 0;
    const slow = async () => {
      most = Math.max(most, ++inFlight);
      await new Promise(r => setTimeout(r, 20));
      inFlight--;
      return ok('clicked');
    };
    const layer = new FakeLayer({ click: slow });
    const { loop } = await setup(
      [{ toolCalls: [call('click', { target: { ref: 'a' }, tabId: 1 }, 'a'), call('click', { target: { ref: 'b' }, tabId: 2 }, 'b'), call('click', { target: { ref: 'c' }, tabId: 1 }, 'c')] }, done()],
      layer,
    );
    await loop.run();
    expect(most).toBe(2);
    expect(layer.calls.filter(x => x.tool === 'click' && x.args.tabId === 1).map(x => (x.args.target as { ref: string }).ref)).toEqual(['a', 'c']);
  });

  it('runs reads together, but one at a time those that build on what the last one kept', async () => {
    for (const [name, together] of [['read', 2], ['memory', 1]] as const) {
      const layer = new FakeLayer();
      let running = 0;
      let most = 0;
      const host = new FakeHost();
      const track = async () => {
        most = Math.max(most, ++running);
        await new Promise(r => setTimeout(r, 20));
        running--;
      };
      layer.call = async () => (await track(), { ok: true, text: 'ok' });
      const agentTool = async () => (await track(), { text: 'ok', isError: false });
      const input = name === 'memory' ? { action: 'list' } : {};
      const { loop } = await setup([{ toolCalls: [call(name, input, 'a'), call(name, input, 'b')] }, done()], layer, { host, agentTool, tools: toolsForRun({ disabled: [], vision: false, agentTools: [MEMORY_TOOL] }) } as Partial<LoopOptions>);
      await loop.run();
      expect([name, most]).toEqual([name, together]);
    }
  });

  it('opens every tab asked for in one reply, and still drops a click aimed at the page that changed', async () => {
    const layer = new FakeLayer();
    const ran: string[] = [];
    layer.call = async tool => (ran.push(tool), { ok: true, text: 'ok', receipt: { effect: { verdict: 'changed' }, newTab: { tabId: ran.length + 1 } } } as unknown as Result);
    const open = (id: string) => call('tabs', { action: 'open', url: `https://${id}.example` }, id);
    const { loop } = await setup([{ toolCalls: [open('a'), open('b'), open('c')] }, { toolCalls: [open('e'), call('click', { target: { ref: 'a1' } }, 'f')] }, done()], layer);
    await loop.run();
    expect(ran).toEqual(['tabs', 'tabs', 'tabs', 'tabs']);
  });

  it('loads a deferred tool through load_tools, and runs one called by name without it', async () => {
    const layer = new FakeLayer();
    const full = toolsForRun({ vision: false });
    const tools = full.filter(t => t.name !== 'emulate' && t.name !== 'diagnostics');
    const loadTools = { ...tools[0]!, name: 'load_tools', source: 'agent' as const };
    const { loop } = await setup([{ toolCalls: [call('load_tools', { names: ['emulate', 'nothing'] }, 'l')] }, { toolCalls: [call('diagnostics', { kind: 'console' }, 'd')] }, done()], layer, { tools: [...tools, loadTools], fullTools: full });
    await loop.run();
    expect(loop.options.tools.map(t => t.name)).toEqual(expect.arrayContaining(['emulate', 'diagnostics']));
  });

  it('runs a call the model library marked unavailable once the tool is loaded', async () => {
    const layer = new FakeLayer();
    const full = toolsForRun({ vision: false });
    const marked = { ...call('diagnostics', { kind: 'console' }, 'd'), invalid: "Model tried to call unavailable tool 'diagnostics'. Available tools: read." };
    const { c, loop } = await setup([{ toolCalls: [marked] }, done()], layer, { tools: full.filter(t => t.name !== 'diagnostics'), fullTools: full });
    await loop.run();
    expect(layer.calls.map(x => x.tool)).toContain('diagnostics');
    expect((await results(c.id)).d).not.toMatch(/could not be read|not available/);
  });

  it('refuses a switched-off tool and an unknown one at dispatch', async () => {
    const { c, loop, layer } = await setup([
      { toolCalls: [call('hover', { target: { ref: 'a1' } }, 'a')] },
      { toolCalls: [call('eval', { code: '1' }, 'b')] },
      done(),
    ]);
    await loop.run();
    expect(layer.calls).toHaveLength(0);
    const r = await results(c.id);
    expect(r.a).toMatch(/not available in this run/);
    expect(r.b).toMatch(/eval is not available/);
  });

  it('cuts only a result larger than the cap (250,000 characters) and keeps the end marker', async () => {
    const big = `read · ok\nThe text …\n<<<page-content 0123456789ab site=x>>>\n${'x'.repeat(400_000)}\n<<<end-page-content 0123456789ab>>>`;
    const { c, loop } = await setup(
      [{ toolCalls: [call('read', {}, 'a')] }, done()],
      new FakeLayer({ read: () => ok(big) }),
    );
    await loop.run();
    const text = (await results(c.id)).a;
    expect(text.length).toBeLessThan(250_200);
    expect(text).toContain('<<<end-page-content 0123456789ab>>>');
    expect(text.trim().endsWith('characters.')).toBe(true);
  });

  it('ends with a plain answer when the model calls no tool', async () => {
    const { loop } = await setup([{ text: 'Here is the answer.' }]);
    expect(await loop.run()).toMatchObject({ status: 'done', outcome: 'success', turns: 1 });
  });

  it('stops: the stream is aborted and remaining calls get results', async () => {
    const controller = new AbortController();
    const layer = new FakeLayer({
      click: () => {
        controller.abort();
        return ok('c', { receipt: receipt() });
      },
    });
    const { c, loop } = await setup(
      [{ toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')] }],
      layer,
      { signal: controller.signal },
    );
    expect((await loop.run()).status).toBe('stopped');
    expect((await results(c.id)).b).toMatch(/^aborted/);
  });

  it('skips the rest of the batch when the user sent a message, and delivers it next turn', async () => {
    const queue: string[] = [];
    const layer = new FakeLayer({
      click: () => {
        queue.push('Use the second address instead');
        return ok('c', { receipt: receipt() });
      },
    });
    const { c, loop, scripted } = await setup(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'a'), call('click', { target: { ref: 'a2' } }, 'b')] },
        done(),
      ],
      layer,
      {
        takeSteering: () => queue.splice(0),
      },
    );
    loop.hasSteering = () => queue.length > 0;
    await loop.run();
    expect((await results(c.id)).b).toBe('skipped: the user sent a message.');
    const second = scripted.calls[1].prompt.at(-1) as { role: string; content: Array<{ text?: string }> };
    expect(second.role).toBe('user');
    expect(JSON.stringify(second.content)).toContain('Use the second address instead');
  });
});

describe('a text with a blank still in it', () => {
  it('is not typed, so it cannot be sent', async () => {
    const layer = new FakeLayer({});
    const { c, loop } = await setup([{ toolCalls: [call('set', { target: { ref: 'a1' }, value: 'Regards, [Your name]' }, 'a')] }, done()], layer);
    await loop.run();
    expect((await results(c.id)).a).toContain('Nothing was typed');
  });
});

describe('a file sent while the task runs', () => {
  it('reaches the model in the same task with its message', async () => {
    const queue = [{ text: 'Use this logo too', parts: [{ type: 'attachment' as const, id: 'f1', name: 'logo-notes.txt', mimeType: 'text/plain', size: 9 }] }];
    const { c, loop, scripted } = await setup(
      [{ toolCalls: [call('read', {}, 'a')] }, done()],
      new FakeLayer({}),
      { takeSteering: () => queue.splice(0) } as Partial<LoopOptions>,
    );
    await putBlob({ id: 'f1', name: 'logo-notes.txt', mimeType: 'text/plain', size: 9, conversationId: c.id, data: new Blob(['BLUE LOGO']), createdAt: new Date().toISOString() });
    await loop.run();
    const sent = JSON.stringify(scripted.calls.at(-1)!.prompt);
    expect(sent).toContain('Use this logo too');
    expect(sent).toContain('logo-notes.txt');
    expect(sent).toContain('BLUE LOGO');
  });
});

describe('a message sent while a long read runs', () => {
  it('cuts the read short at once instead of holding the message until the read ends', async () => {
    const queue: string[] = [];
    let aborted = false;
    // A read that would take a minute (a deep search): the message arrives 50 ms in.
    const agentTool = (_call: unknown, signal: AbortSignal) =>
      new Promise<{ text: string; isError: boolean }>(resolve => {
        const timer = setTimeout(() => resolve({ text: 'all results', isError: false }), 60_000);
        signal.addEventListener('abort', () => { aborted = true; clearTimeout(timer); resolve({ text: 'partial', isError: false }); }, { once: true });
        setTimeout(() => queue.push('Only Dubai, please'), 50);
      });
    const { c, loop, scripted } = await setup(
      [{ toolCalls: [call('memory', { action: 'list' }, 'a')] }, done()],
      new FakeLayer({}),
      { agentTool, takeSteering: () => queue.splice(0), tools: toolsForRun({ disabled: [], vision: false, agentTools: [MEMORY_TOOL] }) } as Partial<LoopOptions>,
    );
    loop.hasSteering = () => queue.length > 0;
    const started = Date.now();
    await loop.run();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(aborted).toBe(true);
    expect((await results(c.id)).a).toContain('Cut short');
    expect(JSON.stringify(scripted.calls[1].prompt)).toContain('Only Dubai, please');
  });
});

describe('a number the person asked for', () => {
  it('sends an early finish back while each round adds more, and ends as partial only after three rounds in a row add nothing', async () => {
    const fin = (delivered: number, id: string) => ({ toolCalls: [call('done', { outcome: 'success', summary: `Found ${delivered} leads.`, asked: 1000, delivered }, id)] });
    // The second reply answers the separate read of the count the request asks for.
    const { c, loop } = await setup([fin(20, 'd1'), { text: '1000' }, fin(140, 'd2'), fin(140, 'd3'), fin(140, 'd4'), fin(140, 'd5')], new FakeLayer({}));
    const end = await loop.run();
    const r = await results(c.id);
    expect(r.d1).toContain('20 of the 1000');
    expect(r.d2).toContain('140 of the 1000');
    // A round that added nothing (a source down for a minute) is sent back with what to change, twice, before a short finish is accepted.
    expect(r.d3).toContain('1 of 3 such rounds');
    expect(r.d4).toContain('2 of 3 such rounds');
    expect(end.outcome).toBe('partial');
  });
});

describe('Stop while a tool is still busy', () => {
  it('ends the run at once even if the tool never answers', async () => {
    const controller = new AbortController();
    const agentTool = () => new Promise<{ text: string; isError: boolean }>(() => { setTimeout(() => controller.abort(), 50); });
    const { loop } = await setup(
      [{ toolCalls: [call('memory', { action: 'list' }, 'a')] }, done()],
      new FakeLayer({}),
      { agentTool, signal: controller.signal, tools: toolsForRun({ disabled: [], vision: false, agentTools: [MEMORY_TOOL] }) } as Partial<LoopOptions>,
    );
    const started = Date.now();
    expect((await loop.run()).status).toBe('stopped');
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe('a page prompt dialog left open by a call', () => {
  it('dismisses the dialog when the user cancels the hand-over', async () => {
    const layer: FakeLayer = new FakeLayer({
      click: () => {
        layer.pending.set(1, [{ kind: 'dialog', detail: 'prompt «What is your name?»' }]);
        return ok(
          'click · [a1] button «Ask my name» · pointer · dispatched\npending dialog: prompt «What is your name?»',
          {
            receipt: receipt(),
          },
        );
      },
      handle_dialog: args =>
        args.accept
          ? failed('USER_STEP', "Answering it is the user's step: nothing was sent.", {
              details: {
                reason: 'prompt',
                target: 'prompt «What is your name?»',
                site: 'localhost:8787',
                hasBrowserHandler: false,
              },
            })
          : ok('handle_dialog · dismissed prompt «What is your name?»'),
    });
    const host = new FakeHost();
    host.answer = 'cancelled';
    const { c, loop } = await setup(
      [
        { toolCalls: [{ name: 'click', input: { target: { ref: 'a1' } }, id: 'k' }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'partial', summary: 'You cancelled.' }, id: 'd' }] },
      ],
      layer,
      { host },
    );
    await loop.run();
    expect(layer.calls.filter(x => x.tool === 'handle_dialog').map(x => x.args.accept)).toEqual([true, false]);
    expect((await results(c.id)).k).toContain("the user cancelled the step and the page's dialog was dismissed");
  });

  it('is handed to the user at once, though the agent never tries to answer it', async () => {
    const layer: FakeLayer = new FakeLayer({
      click: () => {
        // The click opens the page's prompt dialog.
        layer.pending.set(1, [{ kind: 'dialog', detail: 'prompt «What is your name?»' }]);
        return ok(
          'click · [a1] button «Ask my name» · pointer · dispatched\npending dialog: prompt «What is your name?»',
          {
            receipt: receipt(),
          },
        );
      },
      handle_dialog: () =>
        failed('USER_STEP', "Answering it is the user's step: nothing was sent.", {
          details: {
            reason: 'prompt',
            target: 'prompt «What is your name?»',
            site: 'localhost:8787',
            hasBrowserHandler: true,
          },
        }),
      snapshot: () => {
        layer.pending.set(1, []);
        return ok('outline after the user answered');
      },
    });
    const host = new FakeHost();
    const { c, loop } = await setup(
      [
        { toolCalls: [{ name: 'click', input: { target: { ref: 'a1' } }, id: 'k' }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Answered by you.' }, id: 'd' }] },
      ],
      layer,
      { host },
    );
    const end = await loop.run();
    expect(host.handovers).toHaveLength(1);
    expect(host.handovers[0]).toMatchObject({
      toolCallId: 'k',
      tabId: 1,
      details: { reason: 'prompt', site: 'localhost:8787' },
    });
    // The click is answered with its receipt, the hand-over and what the page shows now.
    const r = await results(c.id);
    expect(r.k).toContain('click · [a1] button «Ask my name»');
    expect(r.k).toContain(
      "they answered the page's prompt dialog themselves and gave the tab back. The dialog is closed",
    );
    // The dialog line from before the user answered is gone.
    expect(r.k).not.toContain('pending dialog:');
    expect(r.k).toContain('outline after the user answered');
    // The extension's own probe was refused by the layer; no answer reached the page.
    expect(layer.calls.filter(x => x.tool === 'handle_dialog')).toEqual([
      expect.objectContaining({ args: { tabId: 1, accept: true } }),
    ]);
    expect(end.status).toBe('done');
  });

  it('still hands it over when the user answered the dialog before the call returned', async () => {
    // The click returns after the user already answered the dialog: the result still names it, the tab has none.
    const layer = new FakeLayer({
      click: () =>
        ok('click · [a1] button «Ask my name» · pointer · dispatched\npending dialog: prompt «What is your name?»', {
          receipt: receipt(),
        }),
    });
    const host = new FakeHost();
    const { c, loop } = await setup(
      [
        { toolCalls: [{ name: 'click', input: { target: { ref: 'a1' } }, id: 'k' }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'You answered it.' }, id: 'd' }] },
      ],
      layer,
      { host },
    );
    await loop.run();
    // The run waits for Done in this order too; the card's facts come from the result.
    expect(host.handovers).toHaveLength(1);
    expect(host.handovers[0].details).toMatchObject({ reason: 'prompt', target: 'prompt «What is your name?»' });
    const r = await results(c.id);
    expect(r.k).not.toContain('pending dialog:');
    expect(r.k).toContain(
      "they answered the page's prompt dialog themselves and gave the tab back. The dialog is closed",
    );
  });

  it('leaves an alert or a confirm with the agent', async () => {
    const layer: FakeLayer = new FakeLayer({
      click: () => {
        layer.pending.set(1, [{ kind: 'dialog', detail: 'confirm «Keep going?»' }]);
        return ok('click · dispatched', { receipt: receipt() });
      },
    });
    const host = new FakeHost();
    const { loop } = await setup(
      [
        { toolCalls: [{ name: 'click', input: { target: { ref: 'a1' } }, id: 'k' }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'ok' }, id: 'd' }] },
      ],
      layer,
      { host },
    );
    await loop.run();
    expect(host.handovers).toHaveLength(0);
    expect(layer.calls.some(x => x.tool === 'handle_dialog')).toBe(false);
  });
});
