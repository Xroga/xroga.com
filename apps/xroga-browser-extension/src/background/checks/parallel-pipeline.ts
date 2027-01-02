// A pipeline of workers in real Chrome: one finds items and hands them on in batches; the other starts at the same time, takes each batch as it is handed
// and works on it while the first is still finding. Checks both ran at once, the second got the first batch before the first worker finished, nothing came
// twice, and the windows closed.
import { listConversations } from '@src/store/conversations';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

// Workers carry the full tool list, which no longer fits the small fixture window.
const ROOMY_PROVIDER = { ...FIXTURE_PROVIDER, models: [{ name: 'fixture-model', overrides: { contextWindow: 128_000 } }] };

const FIXTURES = 'http://localhost:8787';
const status = { when: 'PIPE-PARENT', toolCalls: [{ name: 'parallel_task_status', input: { waitSeconds: 20 } }] };
const take = { when: 'STEP-ADD', toolCalls: [{ name: 'take_items', input: { waitSeconds: 30 } }] };

defineCheck({
  name: 'parallel-pipeline',
  title: 'Pipeline of workers',
  description: 'A worker hands items on while it works; the worker that takes them works on each batch at once.',
  async run() {
    await seedFixtureModel();
    await chrome.storage.local.set({ 'nb.providers': [ROOMY_PROVIDER] });
    await chrome.storage.local.remove('xroga_parallel_jobs_v1');
    await scriptReplies([
      {
        when: 'PIPE-PARENT',
        toolCalls: [{ name: 'start_parallel_tasks', input: { tasks: [
          { id: 'find', instruction: 'STEP-FIND: find low-competition keywords', url: `${FIXTURE_ORIGIN}/c-text.html` },
          { id: 'add', instruction: 'STEP-ADD: add each keyword to the ad group', url: `${FIXTURE_ORIGIN}/c-states.html`, takes: ['find'] },
        ] } }],
      },
      status, status, status, status, status, status,
      { when: 'STEP-FIND', delayMs: 300, toolCalls: [{ name: 'hand_items', input: { items: ['KW-ONE', 'KW-TWO'] } }] },
      { when: 'STEP-FIND', delayMs: 4000, toolCalls: [{ name: 'hand_items', input: { items: ['KW-THREE'] } }] },
      { when: 'STEP-FIND', delayMs: 300, toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Found three keywords.' } }] },
      take, take, take, take,
      { when: 'STEP-ADD', toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Added every keyword.' } }] },
      { when: 'PIPE-PARENT', toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Pipeline finished.' } }] },
    ]);
    const window = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: false });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    const windowsBefore = (await chrome.windows.getAll()).length;
    const knownBefore = new Set((await listConversations()).map(c => c.id));
    try {
      await panel(page.id!, 'type-send', { text: 'PIPE-PARENT: find keywords and add each to my ads as it is found' });
      let last = '';
      for (let i = 0; i < 400; i++) {
        last = (await panel(page.id!, 'read')).status;
        if (last === 'Done') break;
        await sleep(250);
      }
      const workers = (await listConversations()).filter(c => !knownBefore.has(c.id) && c.title.startsWith('Worker: '));
      const requests = (await (await fetch(`${FIXTURES}/__llm/requests`)).json()) as Array<{ messages?: Array<{ role: string; content: unknown }> }>;
      const text = (r: (typeof requests)[number]) => JSON.stringify(r.messages ?? []);
      const firstUser = (r: (typeof requests)[number]) => JSON.stringify((r.messages ?? []).find(m => m.role === 'user')?.content ?? '');
      const of = (tag: string) => requests.map((r, i) => (firstUser(r).includes(tag) ? i : -1)).filter(i => i >= 0);
      const find = of('STEP-FIND');
      const add = of('STEP-ADD');
      const gotFirst = add.find(i => text(requests[i]!).includes('[find] KW-ONE'));
      const gotThird = add.find(i => text(requests[i]!).includes('[find] KW-THREE'));
      const lastAdd = add.at(-1);
      const report = {
        parentStatus: last,
        workers: workers.map(w => `${w.title.slice(0, 24)}:${w.status}`),
        together: find.length > 0 && add.length > 0 && add[0]! < find.at(-1)!,
        firstBatchBeforeFindEnded: gotFirst !== undefined && gotFirst < find.at(-1)!,
        thirdArrived: gotThird !== undefined,
        notTwice: Math.max(0, ...add.map(i => (text(requests[i]!).match(/\[find\] KW-ONE/g) ?? []).length)) === 1,
        ended: add.some(i => text(requests[i]!).includes('nothing more will come')),
        windows: { before: windowsBefore, after: 0 },
        takes: [...new Set(add.flatMap(i => text(requests[i]!).match(/take_items · [^\\]{0,70}/g) ?? []))],
        kwOne: add.map(i => (text(requests[i]!).match(/\[find\] KW-ONE/g) ?? []).length),
      };
      await sleep(800);
      report.windows.after = (await chrome.windows.getAll()).length;
      if (last !== 'Done' || workers.length !== 2 || !workers.every(w => w.status === 'done') || !report.together || !report.firstBatchBeforeFindEnded || !report.thirdArrived || !report.notTwice || !report.ended || report.windows.after !== windowsBefore) {
        throw new Error(JSON.stringify(report));
      }
      return report;
    } finally {
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
      await chrome.storage.local.remove('xroga_parallel_jobs_v1');
      await chrome.storage.local.set({ 'nb.providers': [ROOMY_PROVIDER] });
    }
  },
});
