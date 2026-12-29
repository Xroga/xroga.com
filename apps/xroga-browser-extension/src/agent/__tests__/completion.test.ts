import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import type { LoopOptions } from '../loop';
import { clearsDebt, createsDebt } from '../completion';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer, failed, ok, receipt } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const page = (rev: number, changed: 'none' | 'diff' | 'full' = 'diff') => ({
  tabId: 1,
  url: 'https://x/',
  title: 'X',
  rev,
  changed,
});
const noEffect = ok('n', { receipt: receipt({ effect: { verdict: 'none', signals: [] } }), page: page(3, 'none') });
const effect = (rev: number) => ok('e', { receipt: receipt(), page: page(rev) });
const call = (name: string, input: unknown, id: string) => ({ name, input, id });
const doneCall = (outcome: string, id: string, summary = 'Summary.') => ({
  toolCalls: [call('done', { outcome, summary }, id)],
});

async function run(script: ScriptedReply[], layer: FakeLayer, extra: Partial<LoopOptions> = {}) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Task' }] } });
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
    tools: toolsForRun({ disabled: [], vision: false }),
    layer,
    host: new FakeHost(),
    signal: new AbortController().signal,
    emit: () => undefined,
    turnCap: 100,
    ...extra,
  });
  const end = await loop.run();
  const texts: Record<string, string> = {};
  for (const e of await activeBranch(c.id)) {
    if (e.type === 'message' && e.message.role === 'tool')
      for (const p of e.message.parts) if (p.type === 'tool-result') texts[p.toolCallId] = p.text;
  }
  const notes = (await activeBranch(c.id)).filter(e => e.type === 'message' && e.appOwned?.kind === 'notice').length;
  return { end, texts, notes, scripted, loop };
}

describe('what creates and clears debt', () => {
  it.each([
    ['a dispatched click that changed the page', 'click', effect(4), false],
    ['no effect', 'click', noEffect, true],
    [
      'no effect, postcondition met',
      'click',
      ok('m', { receipt: receipt({ effect: { verdict: 'none', signals: [] }, postcondition: { status: 'met' } }) }),
      false,
    ],
    [
      'unattributable',
      'click',
      ok('u', { receipt: receipt({ effect: { verdict: 'unattributable', signals: [] } }) }),
      true,
    ],
    ['postcondition unmet', 'set', ok('s', { receipt: receipt({ postcondition: { status: 'unmet' } }) }), true],
    ['dispatch unknown', 'press', ok('p', { receipt: receipt({ dispatched: 'unknown' }) }), true],
    ['an error after delivery', 'click', failed('INTERCEPTED', 'x', { delivered: true }), true],
    ['an error before dispatch', 'click', failed('NOT_VISIBLE'), false],
    [
      'a page error',
      'click',
      ok('pe', { receipt: receipt(), pageError: { code: 'CAPTURE_FAILED', message: '', delivered: false, hint: '' } }),
      true,
    ],
    ['a pending dialog', 'click', ok('d', { receipt: receipt(), pending: [{ kind: 'dialog', detail: 'x' }] }), true],
    ['tabs open', 'tabs', ok('t'), false],
  ])('%s', (_name, tool, result, debt) => {
    expect(createsDebt(tool, result)).toBe(debt);
  });

  it('is cleared by a read of the tab, a newer page state or a page condition, never by time alone', () => {
    const item = { toolCallId: 'a', tabId: 1, state: 'open' as const, label: 'click', rev: 3 };
    expect(clearsDebt('snapshot', ok('s', { page: page(4, 'full') }), item)).toBe(true);
    expect(clearsDebt('scroll', effect(4), item)).toBe(true);
    expect(clearsDebt('scroll', effect(3), item)).toBe(false);
    expect(clearsDebt('wait', ok('w', { data: { met: 'text' } }), item)).toBe(true);
    expect(clearsDebt('wait', ok('w', { data: { met: 'time' } }), item)).toBe(false);
    expect(clearsDebt('snapshot', failed('MODAL_PENDING'), item)).toBe(false);
    expect(clearsDebt('snapshot', ok('s', { page: { ...page(4, 'full'), tabId: 2 } }), item)).toBe(false);
  });
});

describe('done and verification debt', () => {
  it.each([
    ok('Ambiguous response', { receipt: receipt({ dispatched: 'unknown' }) }),
    failed('INTERRUPTED', 'Ambiguous response', { delivered: 'unknown' }),
  ])('looks at the page once after an action of unknown outcome, then goes on to the end', async result => {
    let clicks = 0;
    const layer = new FakeLayer({ click: () => (clicks++ ? effect(5) : result), snapshot: () => ok('Order form, still empty', { page: page(4, 'full') }) });
    const { end, texts } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' }, tabId: 1 }, 'first'), call('click', { target: { ref: 'a1' }, tabId: 1 }, 'batch')] },
        { toolCalls: [call('click', { target: { ref: 'a2' }, tabId: 1 }, 'next')] },
        { toolCalls: [call('snapshot', { tabId: 1 }, 'observe')] },
        doneCall('success', 'end'),
      ],
      layer,
      { protectUncertainWrites: true },
    );
    // The second click of the same reply was planned before anyone knew: it is never sent blindly.
    expect(layer.calls.map(c => c.tool)).toEqual(['click', 'snapshot', 'click', 'snapshot']);
    expect(texts.first).toContain('may or may not have happened');
    expect(texts.first).toContain('Order form, still empty');
    expect(texts.batch).toMatch(/^skipped/);
    expect(end).toMatchObject({ status: 'done', outcome: 'success' });
  });

  it('asks for a look first when the page could not be read after such an action, and after a restart', async () => {
    const layer = new FakeLayer({ click: () => effect(5), snapshot: () => ok('s', { page: page(5, 'full') }) });
    const { texts, end } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'early')] },
        { toolCalls: [call('snapshot', {}, 'look')] },
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'after')] },
        { toolCalls: [call('snapshot', {}, 'see')] },
        doneCall('success', 'end'),
      ],
      layer,
      { protectUncertainWrites: true, lookFirst: true },
    );
    expect(texts.early).toMatch(/^Not sent yet/);
    expect(layer.calls.map(c => c.tool)).toEqual(['snapshot', 'click', 'snapshot']);
    expect(end.outcome).toBe('success');
  });

  it('refuses done(success) while debt is left, and accepts it after a read', async () => {
    const layer = new FakeLayer({ click: () => noEffect, snapshot: () => ok('s', { page: page(4, 'full') }) });
    const { end, texts } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] },
        doneCall('success', 'd1'),
        { toolCalls: [call('snapshot', {}, 's')] },
        doneCall('success', 'd2'),
      ],
      layer,
    );
    expect(texts.d1).toMatch(/^refused: you have not seen the result of this action: click/);
    expect(end).toMatchObject({ status: 'done', outcome: 'success' });
  });

  it('ends as partial after two refusals in a row', async () => {
    const layer = new FakeLayer({ click: () => noEffect });
    const { end } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] },
        doneCall('success', 'd1'),
        doneCall('success', 'd2', 'I think it worked.'),
      ],
      layer,
    );
    expect(end).toMatchObject({ status: 'done', outcome: 'partial', summary: 'I think it worked.' });
  });

  it('refuses to close a tab with debt', async () => {
    const layer = new FakeLayer({ click: () => noEffect });
    const { texts } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] },
        { toolCalls: [call('tabs', { action: 'close', tabId: 1 }, 't')] },
        doneCall('partial', 'd'),
      ],
      layer,
    );
    expect(texts.t).toBe('refused: verify the last action on this tab before closing it.');
    expect(layer.calls.some(c => c.tool === 'tabs' && c.args.action === 'close')).toBe(false);
  });

  it('makes debt on a tab that disappeared unverifiable, and lists it in the answer', async () => {
    const layer = new FakeLayer({ click: () => noEffect });
    const script = [{ toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] }, doneCall('success', 'd', 'Sent.')];
    const c = run(script, layer);
    // The tab closes itself after the click.
    setTimeout(() => (layer.tabsData = { tabs: [], activeTabId: null }), 0);
    const { end } = await c;
    expect(end.outcome).toBe('success');
    expect(end.summary).toMatch(/not verified, the tab closed/);
  });

  it('leaves the debt after a wait that only let time pass', async () => {
    const layer = new FakeLayer({ click: () => noEffect, wait: () => ok('w', { data: { met: 'time' } }) });
    const { texts } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] },
        { toolCalls: [call('wait', { ms: 0 }, 'w')] },
        doneCall('success', 'd'),
        doneCall('partial', 'd2'),
      ],
      layer,
    );
    expect(texts.d).toMatch(/^refused/);
  });
});

describe('ending with plain text', () => {
  it('a run that only read ends with its answer', async () => {
    const { end, notes } = await run(
      [{ toolCalls: [call('read', {}, 'r')] }, { text: 'The answer.' }],
      new FakeLayer(),
    );
    expect(end).toMatchObject({ status: 'done', outcome: 'success' });
    expect(notes).toBe(0);
  });

  it('after a verified mutation: a plain reply ends the run, with no second turn', async () => {
    const layer = new FakeLayer({ click: () => effect(4) });
    const { end, notes } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] },
        { text: 'Done, I think.' },
        { text: 'Really done.' },
      ],
      layer,
    );
    expect(notes).toBe(0);
    expect(end).toMatchObject({ status: 'done', outcome: 'success' });
  });
});

describe('guards', () => {
  it('nudges after the same call and outcome three times in six', async () => {
    const layer = new FakeLayer({ find: () => ok('nothing') });
    const same = (id: string) => ({ toolCalls: [call('find', { name: 'Checkout' }, id)] });
    const { texts } = await run([same('a'), same('b'), same('c'), { text: 'Not found.' }], layer);
    expect(texts.b).not.toMatch(/Nanobrowser note/);
    expect(texts.c).toMatch(/\[Nanobrowser note: you made the same call with the same outcome 3 times/);
  });

  it('nudges at two no-effect actions on a target, then more strongly at three, and only far later stops', async () => {
    const layer = new FakeLayer({ click: () => noEffect });
    const click = (id: string) => ({ toolCalls: [call('click', { target: { ref: 'a1' } }, id)] });
    const { texts } = await run([click('a'), click('b'), click('c'), click('d'), doneCall('partial', 's', 'The button did nothing.')], layer);
    expect(texts.b).toMatch(/had no effect 2 times/);
    expect(texts.c).toMatch(/had no effect 3 times[\s\S]*different way/);
    expect(texts.d).toBeDefined();
  });

  it('nudges a change of method after five errors in a row and keeps running; nothing stops the run', async () => {
    const layer = new FakeLayer({ click: () => failed('NOT_VISIBLE') });
    const err = (id: string) => ({ toolCalls: [call('click', { target: { ref: id } }, id)] });
    const five = await run([err('a'), err('b'), err('c'), err('d'), err('e'), doneCall('partial', 's', 'ok'), doneCall('partial', 's2', 'ok')], layer);
    expect(five.texts.e).toMatch(/5 calls in a row failed[\s\S]*materially different method/);
    expect(five.end.outcome).toBe('partial');
    const many = await run([...Array.from({ length: 20 }, (_, i) => err(`x${i}`)), doneCall('failed', 'fin', 'blocked')], new FakeLayer({ click: () => failed('NOT_VISIBLE') }));
    expect(many.end.outcome).toBe('failed');
    expect(many.end.reason ?? '').not.toMatch(/calls in a row failed\.$/);
  });

  it('rechecks the current tab after a stale control and leaves the next action to the model', async () => {
    const layer = new FakeLayer({
      click: (_args, index) => index === 0 ? failed('STALE_DOCUMENT') : effect(5),
      snapshot: () => ok('Fresh controls: [new] Filters', { page: page(4, 'full') }),
    });
    const { texts, end } = await run([
      { toolCalls: [call('click', { target: { ref: 'old' }, tabId: 1 }, 'a')] },
      { toolCalls: [call('click', { target: { ref: 'new' }, tabId: 1 }, 'b')] },
      doneCall('success', 'd'),
    ], layer, { protectUncertainWrites: true });
    expect(layer.calls.map(({ tool, args: { target, tabId } }) => [tool, target ? { target, tabId } : { tabId }])).toEqual([
      ['click', { target: { ref: 'old' }, tabId: 1 }],
      ['snapshot', { tabId: 1 }],
      ['click', { target: { ref: 'new' }, tabId: 1 }],
    ]);
    expect(texts.a).toContain('Fresh controls: [new] Filters');
    expect(end.outcome).toBe('success');
  });

  it('caps the run at its turn limit, with the salvage summary', async () => {
    const layer = new FakeLayer();
    const read = (id: string) => ({ toolCalls: [call('read', { ref: id }, id)] });
    const { end } = await run([read('a'), read('b'), doneCall('partial', 's', 'Half way.')], layer, { turnCap: 2 });
    expect(end).toMatchObject({ status: 'capped', outcome: 'partial', summary: 'Half way.' });
  });
});

describe('the hand-over', () => {
  const userStep = failed('USER_STEP', 'button «Pay» is a payment', {
    details: { reason: 'pay', target: 'button «Pay»', site: 'shop.example' },
  } as never);

  it('stores the partial result, opens the card, and answers the call with a fresh observation on Done', async () => {
    const layer = new FakeLayer({
      click: () => userStep,
      snapshot: () => ok('snapshot · after the user paid', { page: page(9, 'full') }),
    });
    const host = new FakeHost();
    const { end, texts } = await run(
      [
        { toolCalls: [call('click', { target: { ref: 'a1' } }, 'c'), call('click', { target: { ref: 'a2' } }, 'x')] },
        doneCall('success', 'd'),
      ],
      layer,
      { host },
    );
    expect(host.handovers[0]).toMatchObject({ toolCallId: 'c', details: { reason: 'pay' } });
    expect(texts.c).toMatch(
      /hand-over: the user did the step \(pay\) and gave the tab back\.\nsnapshot · after the user paid/,
    );
    // The hand-over stops the batch; the call is never sent again.
    expect(texts.x).toMatch(/^skipped/);
    expect(layer.calls.filter(c => c.tool === 'click')).toHaveLength(1);
    expect(end.outcome).toBe('success');
  });

  it('tells the model when the user cancels', async () => {
    const layer = new FakeLayer({ click: () => userStep });
    const host = new FakeHost();
    host.answer = 'cancelled';
    const { texts } = await run(
      [{ toolCalls: [call('click', { target: { ref: 'a1' } }, 'c')] }, doneCall('partial', 'd')],
      layer,
      { host },
    );
    expect(texts.c).toMatch(/hand-over: the user cancelled the step/);
  });
});

import { emptyAnswer } from '../completion';

describe('emptyAnswer', () => {
  it('flags an empty summary', () => {
    expect(emptyAnswer('')).toMatch(/empty/);
    expect(emptyAnswer(' . ')).toMatch(/empty/);
  });
  it('flags a placeholder left in the text', () => {
    expect(emptyAnswer('The price is {{price}}')).toMatch(/placeholder/);
    expect(emptyAnswer('Result: [answer]')).toMatch(/placeholder/);
  });
  it('lets a real answer through', () => {
    expect(emptyAnswer('The kettle costs 49.90 and ships in 2 days.')).toBeUndefined();
    expect(emptyAnswer('Saved the page as an A4 PDF.')).toBeUndefined();
  });
});

describe('a short finish that hides the count', () => {
  it('takes the count from the request itself, not the one the agent states', async () => {
    const d = (asked: number, delivered: number, id: string) => ({ toolCalls: [call('done', { outcome: 'partial', summary: `${delivered} clients`, asked, delivered }, id)] });
    // The second reply answers the separate count read of the request.
    const { end, texts } = await run([d(1, 51, 'd1'), { text: '200' }, d(1, 51, 'd2'), d(1, 51, 'd3'), d(1, 51, 'd4')], new FakeLayer());
    expect(texts.d1).toContain('Not finished: 51 of the 200');
    expect(end.outcome).toBe('partial');
  });

  it('sends back once a partial finish with items delivered and 0 asked when the request shows no count', async () => {
    const d = (id: string) => ({ toolCalls: [call('done', { outcome: 'partial', summary: '51 clients', asked: 0, delivered: 51 }, id)] });
    const { texts } = await run([d('d1'), { text: '0' }, d('d2')], new FakeLayer());
    expect(texts.d1).toContain('says 0 were asked');
  });

  it('lets a finish with no number asked end as success', async () => {
    const { end } = await run([{ toolCalls: [call('done', { outcome: 'success', summary: 'Found 30 clients.', asked: 0, delivered: 30 }, 'd1')] }, { text: '0' }], new FakeLayer());
    expect(end.outcome).toBe('success');
  });

  it('holds a success claim short of the requested count to it, then ends it as partial', async () => {
    const d = (id: string) => ({ toolCalls: [call('done', { outcome: 'success', summary: '44 leads', asked: 44, delivered: 44 }, id)] });
    const { end, texts } = await run([d('d1'), { text: '200' }, d('d2'), d('d3'), d('d4')], new FakeLayer());
    expect(texts.d1).toContain('Not finished: 44 of the 200');
    expect(end.outcome).toBe('partial');
  });
});
