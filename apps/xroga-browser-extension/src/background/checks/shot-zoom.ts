// A screenshot the agent took shows small in the chat, opens large, zooms in and out, and closes.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

defineCheck({
  name: 'shot-zoom',
  title: 'Screenshot viewer',
  description: 'A small screenshot in the chat opens large with zoom and closes.',
  async run() {
    await seedFixtureModel(64000);
    await chrome.storage.local.set({ 'nb.providers': [{ ...FIXTURE_PROVIDER, models: [{ name: 'fixture-model', overrides: { contextWindow: 64000, vision: true } }] }] });
    const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-text.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    try {
      await scriptReplies([{ toolCalls: [{ name: 'screenshot', input: {} }] }, { text: 'Looked.' }]);
      await panel(page.id!, 'type-send', { text: 'Show me the page' });
      await waitForText(page.id!, 'Looked.', 30_000);
      await sleep(800);
      const body = async () => (await panel(page.id!, 'read')).body as string;
      const press = async (label: string) => {
        const done = await panel(page.id!, 'click', { label });
        await sleep(300);
        return done.ok;
      };
      const opened = await press('The screenshot the agent saw');
      const atFull = (await body()).includes('100%');
      const zoomedIn = (await press('Zoom in')) && (await body()).includes('150%');
      const zoomedOut = (await press('Zoom out')) && (await body()).includes('100%');
      const closed = (await press('Close')) && !(await body()).includes('100%');
      const report = { opened, atFull, zoomedIn, zoomedOut, closed };
      if (Object.values(report).some(v => !v)) throw new Error(JSON.stringify({ ...report, body: (await body()).slice(-600) }));
      return report;
    } finally {
      await chrome.tabs.remove(view.id!).catch(() => undefined);
      await chrome.tabs.remove(page.id!).catch(() => undefined);
    }
  },
});
