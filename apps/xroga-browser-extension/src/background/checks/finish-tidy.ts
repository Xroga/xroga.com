// When a task succeeds: the tab Xroga opened is closed, the person's tab stays, and the coloured group is gone.
import { runManager } from '@src/extension';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

defineCheck({
  name: 'finish-tidy',
  title: 'Tabs after a finished task',
  description: 'The group is removed and the tab the agent opened is closed; the person’s tab stays.',
  async run() {
    await seedFixtureModel(64000);
    const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-text.html`, active: false });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: true });
    await waitForLoad(view.id!);
    await sleep(600);
    const opened = `${FIXTURE_ORIGIN}/c-effects.html`;
    try {
      await scriptReplies([
        { toolCalls: [{ name: 'tabs', input: { action: 'open', url: opened } }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Looked it up.', asked: 0, delivered: 0 } }] },
      ]);
      await panel(page.id!, 'type-send', { text: 'Look up the other page and tell me' });
      await waitForText(page.id!, "What should I do next?", 30_000);
      const report = {
        openedGone: !(await chrome.tabs.query({})).some(t => t.url === opened),
        mineStays: !!(await chrome.tabs.get(page.id!).catch(() => null)),
        ungrouped: (await chrome.tabs.get(page.id!)).groupId === -1,
      };
      if (Object.values(report).some(v => !v)) throw new Error(JSON.stringify(report));

      // A task that fails closes what it opened too.
      await scriptReplies([
        { toolCalls: [{ name: 'tabs', input: { action: 'open', url: opened } }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'failed', summary: 'Could not find it.', asked: 1, delivered: 0 } }] },
      ]);
      await panel(page.id!, 'type-send', { text: 'Try the other page' });
      await waitForText(page.id!, 'I closed 1 tab I had opened', 30_000);
      if ((await chrome.tabs.query({})).some(t => t.url === opened)) throw new Error('a failed task left its tab open');

      // A new message typed while a task runs joins that task, even from a fresh chat.
      await scriptReplies([{ text: 'Working on the first.', delayMs: 5000 }, { text: 'Both handled.', run: true }]);
      await panel(page.id!, 'type-send', { text: 'First job' });
      await sleep(500);
      await panel(page.id!, 'type-send', { text: '/new' });
      await sleep(300);
      await sleep(500);
      await panel(page.id!, 'type-send', { text: 'And this too' });
      await waitForText(page.id!, 'Both handled.', 30_000);
      const chat = (await panel(page.id!, 'read')).body;
      if (!chat.includes('First job') || !chat.includes('Added to this task: And this too')) throw new Error('the new message did not join: ' + chat.slice(-600));
      // Closing Xroga's panel in the middle of a task closes what the task opened, and only that.
      await panel(page.id!, 'type-send', { text: '/new' });
      await sleep(600);
      await scriptReplies([{ toolCalls: [{ name: 'tabs', input: { action: 'open', url: opened } }] }, { text: 'Still looking.', delayMs: 20_000 }]);
      await panel(page.id!, 'type-send', { text: 'Look it up once more' });
      for (let i = 0; i < 100 && !(await chrome.tabs.query({})).some(t => t.url === opened); i++) await sleep(200);
      if (!(await chrome.tabs.query({})).some(t => t.url === opened)) throw new Error('the task never opened its tab');
      await runManager.panelClosed();
      if ((await chrome.tabs.query({})).some(t => t.url === opened)) throw new Error('closing the panel left the opened tab');
      if (!(await chrome.tabs.get(page.id!).catch(() => null))) throw new Error('closing the panel took the person\'s tab');
      return { ...report, joined: true, closedWithPanel: true };
    } finally {
      await chrome.tabs.remove(view.id!).catch(() => undefined);
      await chrome.tabs.remove(page.id!).catch(() => undefined);
    }
  },
});
