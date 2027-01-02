// A reply that takes long is said to be work in progress, not a hang, and the note goes once the reply is in.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

defineCheck({
  name: 'slow-step',
  title: 'A slow step is explained',
  description: 'After 20 seconds of waiting the panel says it is still working.',
  async run() {
    await seedFixtureModel(64000);
    await chrome.storage.local.set({ 'nb.providers': [FIXTURE_PROVIDER] });
    const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-text.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    for (let i = 0; i < 100 && !(await panel(page.id!, 'read').then(() => true, () => false)); i++) await sleep(200);
    await sleep(600);
    const body = async () => (await panel(page.id!, 'read')).body as string;
    try {
      await scriptReplies([{ delayMs: 25_000, text: 'Took a while.' }]);
      await panel(page.id!, 'type-send', { text: 'Take your time' });
      await sleep(8_000);
      const early = (await body()).includes('isn’t stuck');
      await sleep(14_000);
      const late = (await body()).includes('isn’t stuck');
      await waitForText(page.id!, 'Took a while.', 20_000);
      await sleep(600);
      const after = (await body()).includes('isn’t stuck');
      const report = { quietAtFirst: !early, saidWhenSlow: late, goneWhenAnswered: !after };
      if (Object.values(report).some(v => !v)) throw new Error(JSON.stringify({ ...report, body: (await body()).slice(-600) }));
      return report;
    } finally {
      await chrome.tabs.remove(view.id!).catch(() => undefined);
      await chrome.tabs.remove(page.id!).catch(() => undefined);
    }
  },
});
