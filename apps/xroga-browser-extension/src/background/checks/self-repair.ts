// Self-repair in real Chrome: a button covered by a banner fails, the run gets past it, and the next task is told how.
// The extension also remembers how the task was finished and offers it.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel, waitForText } from './panel-chat';

const click = (name: string) => ({ toolCalls: [{ name: 'click', input: { target: { role: 'button', name } } }] });
const sent = async () => JSON.stringify(((await (await fetch('http://localhost:8787/__llm/requests')).json()) as Array<{ tools?: unknown[] }>).filter(r => r.tools?.length));

defineCheck({
  name: 'self-repair',
  title: 'Self-repair and learning',
  description: 'A covered button is got past, the way is kept, and the next task like it is told at once.',
  async run() {
    await chrome.storage.local.remove(['xroga_repairs_v1', 'xroga_experience_v1']);
    const report: Record<string, unknown> = {};
    const attempt = async (label: string) => {
      await seedFixtureModel();
      const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-cookie-banner.html`, active: false });
      await waitForLoad(page.id!);
      const view = await chrome.tabs.create({ url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: true });
      await waitForLoad(view.id!);
      await sleep(600);
      try {
        await scriptReplies([
          click('Accept terms'),
          click('Dismiss'),
          click('Accept terms'),
          { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: `Accepted ${label}.` } }] },
        ]);
        const started = Date.now();
        await panel(page.id!, 'type-send', { text: 'accept the terms on this cookie page' });
        await waitForText(page.id!, `Accepted ${label}.`, 30_000);
        report[`${label}Ms`] = Date.now() - started;
        const [shown] = await chrome.scripting.executeScript({ target: { tabId: page.id! }, func: () => document.getElementById('clicks')?.textContent });
        report[`${label}Clicked`] = shown?.result === '1 clicks';
        return await sent();
      } finally {
        await chrome.tabs.remove(view.id!).catch(() => undefined);
        await chrome.tabs.remove(page.id!).catch(() => undefined);
      }
    };
    const first = await attempt('first');
    report.firstHitTheBanner = first.includes('OBSCURED');
    await sleep(500);
    const kept = await chrome.storage.local.get(['xroga_repairs_v1', 'xroga_experience_v1']);
    report.kept = JSON.stringify(kept).slice(0, 600);
    report.fixStored = JSON.stringify(kept.xroga_repairs_v1 ?? '').includes('Dismiss') || JSON.stringify(kept.xroga_repairs_v1 ?? '').includes('click');
    report.wayStored = JSON.stringify(kept.xroga_experience_v1 ?? '').includes('click');
    const second = await attempt('second');
    report.toldTheFix = second.includes('Self-repair') || second.includes('has failed like this');
    report.toldTheWay = second.includes('Learned from earlier tasks');
    const failed = Object.entries(report).filter(([, v]) => v === false);
    if (failed.length) throw new Error(`failed: ${JSON.stringify(report)}`);
    return report;
  },
});
