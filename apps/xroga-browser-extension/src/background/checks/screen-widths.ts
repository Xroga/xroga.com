// In a task, the screenshot tool shows the page as a phone and a desktop would lay it out, and the page keeps its own width afterwards.
import { activeBranch, listConversations } from '@src/store/conversations';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { defineCheck } from './registry';
import { sleep, waitForLoad } from './helpers';
import { FIXTURE_PROVIDER, panel, scriptReplies, seedFixtureModel } from './panel-chat';

defineCheck({
  name: 'screen-widths',
  title: 'Screenshots at a screen width',
  description: 'A phone and a desktop width give pictures that wide; the page keeps its own width afterwards.',
  async run() {
    await seedFixtureModel();
    const stored = (await chrome.storage.local.get('nb.settings'))['nb.settings'] ?? {};
    await chrome.storage.local.set({ 'nb.providers': [{ ...FIXTURE_PROVIDER, models: [{ name: 'fixture-model', overrides: { contextWindow: 200000, vision: true } }] }], 'nb.settings': { ...stored, defaultMode: 'auto' } });
    const page = await chrome.tabs.create({ url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
    await waitForLoad(page.id!);
    const view = await chrome.tabs.create({ url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
    await waitForLoad(view.id!);
    await sleep(600);
    const inner = async () => (await chrome.scripting.executeScript({ target: { tabId: page.id! }, func: () => innerWidth }))[0]!.result as number;
    const tag = 'SIZE-1';
    await scriptReplies([
      { when: tag, toolCalls: [{ name: 'screenshot', input: { width: 390 } }] },
      { when: tag, toolCalls: [{ name: 'screenshot', input: { width: 1920 } }] },
      { when: tag, toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Checked both sizes.' } }] },
    ]);
    try {
      const before = await inner();
      await panel(page.id!, 'type-send', { text: `${tag}: look at this page on a phone and a desktop` });
      let status = '';
      for (let i = 0; i < 300 && status !== 'Done'; i++) {
        await sleep(200);
        status = (await panel(page.id!, 'read')).status;
      }
      const conversation = (await listConversations()).find(c => c.title.startsWith(tag));
      const texts = conversation ? (await activeBranch(conversation.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' && p.toolName === 'screenshot' ? [p.text.slice(0, 200)] : [])) : [])) : [];
      const report = { status, before, after: await inner(), texts };
      if (status !== 'Done' || report.after !== before || !/390/.test(texts[0] ?? '') || !/(1792|1920)×/.test(texts[1] ?? '')) throw new Error(JSON.stringify(report));
      return report;
    } finally {
      for (const t of [view, page]) await chrome.tabs.remove(t.id!).catch(() => undefined);
    }
  },
});
