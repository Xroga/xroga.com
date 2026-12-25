// What the person sees at the end of a run, and that nothing on the way to it can sit silent: a program runs and shows its steps, a long fixed wait
// ends when the page has settled, and once the answer is there the panel says it is finished and nothing keeps moving (testers, 2026-12-26).
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

defineCheck({
  name: 'finish-line',
  title: 'A finished run says so',
  description: 'A program, a long wait on a page that settles, then the answer: the panel shows Completed and no spinner; a new message starts clean.',
  async run() {
    await seedFixtureModel();
    await chrome.storage.local.set({ 'nb.providers': [FIXTURE_PROVIDER] });
    const windowId = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId, url: `${FIXTURE_ORIGIN}/c-text.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ windowId, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    const until = async (text: string, limitMs: number) => {
      const from = Date.now();
      let last = await panel(page.id!, 'read');
      while (!last.transcript.includes(text) && Date.now() - from < limitMs) {
        await sleep(100);
        last = await panel(page.id!, 'read');
      }
      return { ms: Date.now() - from, seen: last.transcript.includes(text), panel: last };
    };
    // The page writes something 3 s into the wait and is still after that.
    await scriptReplies([
      { toolCalls: [{ name: 'run_code', input: { code: 'const a = await tools.read({ format: "text" }); inspect("read " + (a.text.length > 0));' } }] },
      { toolCalls: [{ name: 'wait', input: { ms: 60_000 } }] },
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'FIRST-ANSWER ready.' } }] },
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'SECOND-ANSWER ready.' } }] },
    ]);
    await panel(page.id!, 'type-send', { text: 'Read this page and wait for its news' });
    setTimeout(() => void chrome.scripting.executeScript({ target: { tabId: page.id! }, func: () => { document.body.append('news arrived'); } }), 9_000);
    const first = await until('FIRST-ANSWER', 50_000);
    const finished = await until('Completed', 5_000);
    const second = await (async () => {
      await panel(page.id!, 'type-send', { text: 'Something else now' });
      return until('SECOND-ANSWER', 20_000);
    })();
    const last = await until('Completed', 5_000);
    const out = { firstMs: first.ms, first: first.seen, completedAfterMs: finished.ms, completed: finished.seen, still: finished.panel.status, second: second.seen, lastCompleted: last.seen, transcript: finished.panel.transcript.slice(-500) };
    if (!first.seen || !finished.seen || !second.seen || !last.seen || /Working|Thinking|Starting/.test(finished.panel.transcript.split('FIRST-ANSWER')[1] ?? '')) throw new Error(JSON.stringify(out));
    return out;
  },
});
