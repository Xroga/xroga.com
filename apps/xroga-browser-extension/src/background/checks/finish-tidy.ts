// When a task succeeds: the tab Xroga opened is closed, the person's tab stays, and the coloured group is gone.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

defineCheck({
  name: 'finish-tidy',
  title: 'Tabs after a finished task',
  description: 'The group is removed and the tab the agent opened is closed; the person’s tab stays.',
  async run() {
    await seedFixtureModel();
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
      return report;
    } finally {
      await chrome.tabs.remove(view.id!).catch(() => undefined);
      await chrome.tabs.remove(page.id!).catch(() => undefined);
    }
  },
});
